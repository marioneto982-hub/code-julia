import { guardedHandler, adminClient, corsHeaders } from "../_shared/guardrails.ts";
import { normalizeMessage } from "../_shared/message-normalizer.ts";
import { buildUnderstanding, type StructuredUnderstanding } from "../_shared/julia-understanding.ts";
import { buildShortTermMemory, wouldRepeatQuestion, type ShortTermMemory } from "../_shared/julia-memory.ts";
import { shouldConsultAiAgent, type ConsultDecision } from "../_shared/julia-consult-decision.ts";
import { consultAiAgentBeforeReply, type AiConsultResult } from "../_shared/julia-ai-consult.ts";
import { getSafeFallback, shouldUseFallback } from "../_shared/julia-fallback.ts";

const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANTHROPIC_API_KEY = Deno.env.get("ANTHROPIC_API_KEY")!;
const AI_GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";

const FALLBACK_MSG_TEMPLATE = (name: string) =>
  `Oi ${name}, recebi sua mensagem. Em instantes te retorno com as informações.`;
const FALLBACK_MSG_GENERIC = "Oi, recebi sua mensagem. Em instantes te retorno com as informações.";
const FALLBACK_UNIDENTIFIED = "Oi! Recebi sua mensagem mas preciso identificar seu cadastro. Pode me informar seu CPF?";

const PHASE5_SUBSTEPS = {
  ADDRESS: "aguardando_confirmacao_endereco",
  VALUES: "aguardando_confirmacao_valores",
  DONE: "concluido",
  // Legacy substeps kept for backward compatibility with persisted DB values
  DOCUMENT: "aguardando_documento",
  DOCUMENT_CONFIRMATION: "aguardando_confirmacao_documento",
} as const;

type Phase5Substep = typeof PHASE5_SUBSTEPS[keyof typeof PHASE5_SUBSTEPS];

const sb = adminClient;

// ════════════════════════════════════════════════════════════
// Z-API HELPERS
// ════════════════════════════════════════════════════════════

function zapiBaseUrl(): string {
  const instanceId = Deno.env.get("ZAPI_INSTANCE_ID");
  const token = Deno.env.get("ZAPI_TOKEN");
  if (!instanceId || !token) throw new Error("ZAPI credentials not configured");
  return `https://api.z-api.io/instances/${instanceId}/token/${token}`;
}

function zapiHeaders(): Record<string, string> {
  const clientToken = Deno.env.get("ZAPI_CLIENT_TOKEN");
  if (!clientToken) throw new Error("ZAPI_CLIENT_TOKEN not configured");
  return { "Client-Token": clientToken, "Content-Type": "application/json" };
}

async function sendWhatsApp(phone: string, message: string) {
  try {
    const resp = await fetch(`${zapiBaseUrl()}/send-text`, {
      method: "POST",
      headers: zapiHeaders(),
      body: JSON.stringify({ phone, message }),
    });
    const data = await resp.json();
    console.log("Z-API sent:", resp.status);
    return data;
  } catch (e) {
    console.error("Z-API send failed:", e);
    return null;
  }
}
// ════════════════════════════════════════════════════════════
// CONVERSATION SESSION CONTROL — LOCKING
// ════════════════════════════════════════════════════════════

const LOCK_TIMEOUT_MS = 30_000; // 30s — auto-release stale locks

async function getOrCreateConversationSession(
  supabase: any, debtorId: string, caseId: string, tenantId: string,
): Promise<{ session: any; isNew: boolean } | null> {
  // Try to find active session for this debtor
  const { data: existing } = await supabase
    .from("conversation_sessions")
    .select("*")
    .eq("debtor_id", debtorId)
    .eq("tenant_id", tenantId)
    .eq("status", "active")
    .maybeSingle();

  if (existing) {
    // Auto-release stale locks (>30s)
    if (existing.locked && existing.locked_at) {
      const lockAge = Date.now() - new Date(existing.locked_at).getTime();
      if (lockAge > LOCK_TIMEOUT_MS) {
        console.log(`Auto-releasing stale lock on session ${existing.id} (${lockAge}ms old)`);
        await supabase.from("conversation_sessions").update({
          locked: false, locked_at: null,
        }).eq("id", existing.id);
        existing.locked = false;
        existing.locked_at = null;
      }
    }
    return { session: existing, isNew: false };
  }

  // Create new session
  const { data: newSession, error } = await supabase
    .from("conversation_sessions")
    .insert({
      debtor_id: debtorId,
      case_id: caseId,
      tenant_id: tenantId,
      status: "active",
      current_step: "greeting",
      turn_count: 0,
      locked: false,
    })
    .select()
    .single();

  if (error) {
    // Unique constraint violation = another request just created one
    if (error.code === "23505") {
      const { data: retry } = await supabase
        .from("conversation_sessions")
        .select("*")
        .eq("debtor_id", debtorId)
        .eq("tenant_id", tenantId)
        .eq("status", "active")
        .maybeSingle();
      if (retry) return { session: retry, isNew: false };
    }
    console.error("Failed to create conversation_session:", error);
    return null;
  }

  return { session: newSession, isNew: true };
}

async function acquireLock(supabase: any, sessionId: string): Promise<boolean> {
  // Atomic: only succeeds if locked=false
  const { data, error } = await supabase
    .from("conversation_sessions")
    .update({ locked: true, locked_at: new Date().toISOString() })
    .eq("id", sessionId)
    .eq("locked", false)
    .select("id")
    .maybeSingle();

  if (error) { console.error("Lock acquire error:", error); return false; }
  return !!data;
}

async function releaseLock(
  supabase: any, sessionId: string,
  updates: {
    turn_count?: number;
    current_step?: string;
    current_phase?: number;
    identity_confirmed?: boolean;
    presentation_done?: boolean;
    address_confirmed?: boolean;
    phase5_substep?: Phase5Substep | null;
  } = {},
): Promise<void> {
  try {
    await supabase.from("conversation_sessions").update({
      locked: false,
      locked_at: null,
      last_message_at: new Date().toISOString(),
      ...updates,
    }).eq("id", sessionId);
  } catch (e) {
    console.error("Lock release error (non-blocking):", e);
  }
}

async function closeConversationSession(supabase: any, sessionId: string, debtorId?: string, tenantId?: string): Promise<void> {
  try {
    // 1. Close session
    await supabase.from("conversation_sessions").update({
      status: "closed", locked: false, locked_at: null,
    }).eq("id", sessionId);

    // 2. Clear pending messages from queue for this debtor (keep processed ones)
    if (debtorId && tenantId) {
      await supabase.from("message_queue")
        .update({ status: "skipped", updated_at: new Date().toISOString() })
        .eq("debtor_id", debtorId)
        .eq("tenant_id", tenantId)
        .in("status", ["pending"]);
    }

    console.log(`Session ${sessionId} closed. Pending messages cleared for debtor ${debtorId}`);
  } catch (e) {
    console.error("Session close error:", e);
  }
}

// ════════════════════════════════════════════════════════════
// PHONE NORMALIZATION — ALL BRAZILIAN VARIANTS
// ════════════════════════════════════════════════════════════

function generatePhoneVariants(phone: string): string[] {
  const digits = phone.replace(/\D/g, "");
  const withCountry = digits.startsWith("55") ? digits : "55" + digits;
  const ddd = withCountry.slice(2, 4);
  const local = withCountry.slice(4);

  const variants: string[] = [];
  let full13: string;
  let full12: string;

  if (local.length === 9 && local.startsWith("9")) {
    full13 = `55${ddd}${local}`;
    full12 = `55${ddd}${local.slice(1)}`;
  } else if (local.length === 8) {
    full13 = `55${ddd}9${local}`;
    full12 = `55${ddd}${local}`;
  } else {
    full13 = withCountry;
    full12 = withCountry;
  }

  variants.push(
    full13, full12,
    `+${full13}`, `+${full12}`,
    full13.slice(2), full12.slice(2),
    full13.slice(-11), full13.slice(-10),
    full12.slice(-11), full12.slice(-10),
  );
  return [...new Set(variants)];
}

async function findDebtorByPhone(supabase: any, phone: string): Promise<any | null> {
  const variants = generatePhoneVariants(phone);
  console.log(`Phone variants: ${JSON.stringify(variants)}`);

  // PHASE 1: Exact match — high confidence, no false positives
  const exactConditions = variants.flatMap(v => [
    `phone_primary.eq.${v}`,
    `phone_secondary.eq.${v}`,
  ]);

  const { data: exactMatch, error: exactErr } = await supabase
    .from("debtors")
    .select("id, name, tenant_id, document_number, phone_primary")
    .or(exactConditions.join(","))
    .limit(5);

  if (exactErr) console.error("Debtor exact lookup error:", exactErr);

  if (exactMatch?.length === 1) {
    console.log(`Phone exact match: ${exactMatch[0].name} (${exactMatch[0].id})`);
    return exactMatch[0];
  }

  if (exactMatch && exactMatch.length > 1) {
    // Multiple exact matches — pick the one with an active case
    console.warn(`Phone exact match returned ${exactMatch.length} debtors — checking active cases`);
    for (const debtor of exactMatch) {
      const { data: activeCase } = await supabase
        .from("collection_cases")
        .select("id")
        .eq("debtor_id", debtor.id)
        .eq("tenant_id", debtor.tenant_id)
        .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
        .limit(1);
      if (activeCase?.length) {
        console.log(`Phone match resolved by active case: ${debtor.name} (${debtor.id})`);
        return debtor;
      }
    }
    // No active case found — return first match
    console.warn(`No active case among exact matches — returning first: ${exactMatch[0].name}`);
    return exactMatch[0];
  }

  // PHASE 2: Suffix LIKE match — lower confidence, log warning
  const last11 = variants[0].slice(-11);
  const last10 = variants[0].slice(-10);
  const likeConditions = [
    `phone_primary.like.%${last11}`, `phone_secondary.like.%${last11}`,
    `phone_primary.like.%${last10}`, `phone_secondary.like.%${last10}`,
  ];

  const { data: likeMatch, error: likeErr } = await supabase
    .from("debtors")
    .select("id, name, tenant_id, document_number, phone_primary")
    .or(likeConditions.join(","))
    .limit(5);

  if (likeErr) console.error("Debtor LIKE lookup error:", likeErr);

  if (likeMatch?.length === 1) {
    console.warn(`Phone LIKE match (lower confidence): ${likeMatch[0].name} (${likeMatch[0].id}) for phone ${phone}`);
    return likeMatch[0];
  }

  if (likeMatch && likeMatch.length > 1) {
    // Multiple LIKE matches — try to resolve by active case
    console.warn(`Phone LIKE match returned ${likeMatch.length} debtors — ambiguous`);
    for (const debtor of likeMatch) {
      const { data: activeCase } = await supabase
        .from("collection_cases")
        .select("id")
        .eq("debtor_id", debtor.id)
        .eq("tenant_id", debtor.tenant_id)
        .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
        .limit(1);
      if (activeCase?.length) {
        console.warn(`Ambiguous LIKE match resolved by active case: ${debtor.name} (${debtor.id})`);
        return debtor;
      }
    }
    console.error(`AMBIGUOUS phone match for ${phone} — ${likeMatch.length} debtors, none with active case. Returning null to avoid false positive.`);
    return null;
  }

  console.log(`No debtor found for phone ${phone}`);
  return null;
}

// ════════════════════════════════════════════════════════════
// MESSAGE TYPE DETECTION
// ════════════════════════════════════════════════════════════

type MsgType = "text" | "audio" | "image" | "document" | "video" | "sticker" | "emoji" | "location" | "contact" | "reaction" | "unknown";

function detectMessageType(body: any): MsgType {
  if (body.audio || body.ptt) return "audio";
  if (body.image) return "image";
  if (body.document || body.documentMessage || body.documentWithCaptionMessage) return "document";
  if (body.video) return "video";
  if (body.sticker) return "sticker";
  if (body.location) return "location";
  if (body.contactMessage) return "contact";
  if (body.reactionMessage) return "reaction";
  if (body.text?.message) {
    const text = body.text.message.trim();
    // Check if it's a single emoji (1-4 chars, all emoji)
    const emojiRegex = /^[\p{Emoji_Presentation}\p{Extended_Pictographic}\u200d\ufe0f]{1,8}$/u;
    if (emojiRegex.test(text)) return "emoji";
    return "text";
  }
  // Check for file/document payloads in non-standard fields
  if (body.file?.fileUrl || body.file?.url) return "document";
  return "unknown";
}

function extractMessageContent(body: any, msgType: MsgType): string | null {
  switch (msgType) {
    case "text": return body.text?.message || null;
    case "audio": return "[áudio recebido]";
    case "image": return body.image?.caption || "[foto recebida]";
    case "document": {
      const doc = body.document || body.documentMessage || body.documentWithCaptionMessage || body.file;
      const fileName = doc?.fileName || doc?.title || "documento";
      return doc?.caption || `[documento recebido: ${fileName}]`;
    }
    case "video": return "[vídeo recebido]";
    case "sticker": return "[figurinha]";
    case "emoji": return body.text?.message?.trim() || "👍";
    case "location": return "[localização]";
    case "contact": return "[contato compartilhado]";
    case "reaction": return null;
    default: return null;
  }
}

function extractAudioUrl(body: any): string | null {
  // Z-API sends audio URL in body.audio.audioUrl (confirmed from Z-API docs)
  // Also check alternative field names for robustness
  return body.audio?.audioUrl || body.audio?.url || body.audio?.mediaUrl ||
    body.ptt?.audioUrl || body.ptt?.url || body.ptt?.mediaUrl ||
    body.audioMessage?.url || body.audioMessage?.audioUrl || null;
}

async function transcribeAudio(audioUrl: string): Promise<string | null> {
  const OPENAI_KEY = Deno.env.get("OPENAI_API_KEY");
  if (!OPENAI_KEY) { console.log("No OPENAI_API_KEY for transcription"); return null; }

  try {
    console.log(`Downloading audio from: ${audioUrl}`);

    // Download with Z-API headers in case auth is needed
    const downloadHeaders: Record<string, string> = {};
    const zapiClientToken = Deno.env.get("ZAPI_CLIENT_TOKEN");
    if (zapiClientToken) {
      downloadHeaders["Client-Token"] = zapiClientToken;
    }

    const audioResp = await fetch(audioUrl, { headers: downloadHeaders });
    if (!audioResp.ok) {
      console.error(`Audio download failed: ${audioResp.status} ${audioResp.statusText}`);
      return null;
    }

    const audioBuffer = await audioResp.arrayBuffer();
    console.log(`Audio downloaded: ${audioBuffer.byteLength} bytes`);

    if (audioBuffer.byteLength < 100) {
      console.error("Audio file too small, likely empty");
      return null;
    }

    // Create proper File object with correct mime type for Whisper
    const audioFile = new File([audioBuffer], "audio.ogg", { type: "audio/ogg" });
    const formData = new FormData();
    formData.append("file", audioFile);
    formData.append("model", "whisper-1");
    formData.append("language", "pt");

    console.log("Sending to Whisper API...");
    const whisperResp = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: "Bearer " + OPENAI_KEY },
      body: formData,
    });

    if (!whisperResp.ok) {
      const errText = await whisperResp.text();
      console.error(`Whisper API error: ${whisperResp.status} ${errText}`);
      return null;
    }

    const result = await whisperResp.json();
    const text = result.text?.trim();
    console.log(`Transcription result: "${text?.substring(0, 100)}"`);
    return text && text.length > 0 ? text : null;
  } catch (e) {
    console.error("Transcription error:", e);
    return null;
  }
}

function extractImageUrl(body: any): string | null {
  return body.image?.imageUrl || body.image?.url || null;
}

function extractDocumentUrl(body: any): { url: string; fileName: string; mimeType: string } | null {
  const doc = body.document || body.documentMessage || body.documentWithCaptionMessage;
  if (doc) {
    const url = doc.documentUrl || doc.url || doc.mediaUrl || doc.fileUrl || null;
    const fileName = doc.fileName || doc.title || "document";
    const mimeType = doc.mimetype || doc.mimeType || "application/pdf";
    if (url) return { url, fileName, mimeType };
  }
  if (body.file) {
    const url = body.file.fileUrl || body.file.url || null;
    const fileName = body.file.fileName || "document";
    const mimeType = body.file.mimetype || body.file.mimeType || "application/pdf";
    if (url) return { url, fileName, mimeType };
  }
  return null;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const uint8Array = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 8192;

  for (let i = 0; i < uint8Array.length; i += chunkSize) {
    const chunk = uint8Array.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

async function downloadDocumentBuffer(documentUrl: string): Promise<ArrayBuffer | null> {
  try {
    const zapiClientToken = Deno.env.get("ZAPI_CLIENT_TOKEN");
    const zapiToken = Deno.env.get("ZAPI_TOKEN");
    const isTempDownloadUrl = /backblazeb2\.com\/file\/temp-file-download\//i.test(documentUrl);

    const attempts: Array<Record<string, string>> = isTempDownloadUrl
      ? [
        ...(zapiClientToken ? [{ "Client-Token": zapiClientToken }] : []),
        {},
      ]
      : [
        ...(zapiClientToken && zapiToken ? [{ "Client-Token": zapiClientToken, "Authorization": "Bearer " + zapiToken }] : []),
        ...(zapiClientToken ? [{ "Client-Token": zapiClientToken }] : []),
        {},
      ];

    for (const headers of attempts) {
      const resp = await fetch(documentUrl, { headers });
      console.log(`Document download attempt status=${resp.status} headers=${Object.keys(headers).join(",") || "none"}`);
      if (resp.ok) return await resp.arrayBuffer();
    }

    return null;
  } catch (error) {
    console.error("downloadDocumentBuffer error:", error);
    return null;
  }
}

function normalizeDocumentExtraction(raw: any) {
  if (!raw || typeof raw !== "object") return null;

  const nomeCompleto = raw.nome_completo || raw.nome || null;
  const numeroDocumento = raw.numero_documento || raw.rg_cnh || null;
  const tipoDocumento = raw.tipo_documento || (numeroDocumento ? "CNH" : raw.cpf ? "CPF" : "Documento");

  return {
    nome_completo: nomeCompleto,
    cpf: raw.cpf || null,
    numero_documento: numeroDocumento,
    tipo_documento: tipoDocumento,
    data_nascimento: raw.data_nascimento || null,
    endereco: raw.endereco || null,
    confianca: raw.confianca || null,
    observacoes: raw.observacoes || null,
  };
}

async function analyzePdfWithAnthropic(pdfBase64: string) {
  if (!ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY not configured");
    return null;
  }

  try {
    const resp = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1024,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "document",
                source: {
                  type: "base64",
                  media_type: "application/pdf",
                  data: pdfBase64,
                },
              },
              {
                type: "text",
                text: "Este documento é uma CNH, RG ou CPF brasileiro. Extraia os dados visíveis e responda apenas com JSON válido, sem texto adicional, sem markdown: { \"nome\": \"\", \"cpf\": \"\", \"rg_cnh\": \"\", \"data_nascimento\": \"\", \"endereco\": \"\" }. Use null para campos não visíveis.",
              },
            ],
          },
        ],
      }),
    });

    if (!resp.ok) {
      console.error("Anthropic PDF API error:", resp.status, await resp.text());
      return null;
    }

    const result = await resp.json();
    const textContent = result.content?.[0]?.text || "";
    const cleaned = textContent.replace(/```json\s*|```/g, "").trim();
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    return normalizeDocumentExtraction(jsonMatch ? JSON.parse(jsonMatch[0]) : null);
  } catch (error) {
    console.error("analyzePdfWithAnthropic error:", error);
    return null;
  }
}

async function persistExtractedDocumentData(supabase: any, debtorId: string, tenantId: string, extractedData: any) {
  const updatePayload: any = {};
  if (extractedData?.cpf) updatePayload.document_number = extractedData.cpf.replace(/\D/g, "");
  if (extractedData?.nome_completo) updatePayload.name = extractedData.nome_completo;
  if (extractedData?.data_nascimento) updatePayload.birth_date = extractedData.data_nascimento;
  if (extractedData?.endereco) updatePayload.address = extractedData.endereco;

  if (Object.keys(updatePayload).length > 0) {
    await supabase.from("debtors").update(updatePayload).eq("id", debtorId).eq("tenant_id", tenantId);
  }
}

// ════════════════════════════════════════════════════════════

function classifyEmoji(emoji: string): "positive" | "negative" | "doubt" | "neutral" {
  const positive = /[👍👏✅💪🤝😊😄🙂❤️💚💙🎉🥳😁👌🤩😎💯🔥✨🙌💜🧡💛🫡🫶]/u;
  const negative = /[😢😭😡🤬😤👎🚫❌😠💔😞😩😰😥🥺]/u;
  const doubt = /[🤔❓❗🧐😕🫤🤷]/u;
  if (positive.test(emoji)) return "positive";
  if (negative.test(emoji)) return "negative";
  if (doubt.test(emoji)) return "doubt";
  return "neutral";
}

// ════════════════════════════════════════════════════════════
// SESSION RESTART DETECTION
// ════════════════════════════════════════════════════════════

const RESTART_GREETINGS = new Set([
  "oi", "olá", "ola", "bom dia", "boa tarde", "boa noite",
  "opa", "eae", "eai", "oie", "hey", "oi!",
  "olá!", "bom dia!", "boa tarde!", "boa noite!", "opa!",
]);

function shouldRestartSession(message: string, msgType: MsgType, session: any): boolean {
  if (!session) return false;

  // Check if session is older than 24h since last activity
  const lastActivity = session.updated_at || session.started_at;
  const hoursSinceActivity = (Date.now() - new Date(lastActivity).getTime()) / 3600000;

  if (hoursSinceActivity < 24) return false;

  // Session is stale (>24h). Restart on greetings, emojis, or short messages
  if (msgType === "emoji" || msgType === "sticker") return true;
  if (msgType === "audio") return true;

  const normalized = message.trim().toLowerCase().replace(/[!?.]+$/, "");
  if (RESTART_GREETINGS.has(normalized)) return true;
  if (normalized.length <= 3) return true;

  return false;
}

// ════════════════════════════════════════════════════════════
// NEGOTIATION PHASE LOGIC
// ════════════════════════════════════════════════════════════

const PHASE_LABELS: Record<number, string> = {
  1: "abordagem",
  2: "confirmacao_identidade",
  3: "apresentacao_divida",
  4: "negociacao",
  5: "fechamento",
};

function getNegotiationPhase(
  turn: number, hasPriorMsg: boolean,
  classification?: { intent?: string },
  identityConfirmed?: boolean,
  persistedPhase?: number,
  presentationDone?: boolean,
): { phase: number; label: string } {
  const current = persistedPhase || 1;

  // BUG-IA-01 FIX: compute the ideal phase, then clamp to at most +1 from persisted
  function clampedResult(idealPhase: number): { phase: number; label: string } {
    // Never go backwards, and never advance more than +1 per message
    const clamped = Math.min(idealPhase, current + 1);
    const finalPhase = Math.max(clamped, current);
    return { phase: finalPhase, label: PHASE_LABELS[finalPhase] || PHASE_LABELS[4] };
  }

  const canCloseDeal = Boolean(presentationDone || (current >= 4));
  // RULE 1: If persisted phase is >= 3, NEVER go back to 1 or 2
  if (current >= 3) {
    // Payment acceptance → wants closing, but clamped to +1
    if (canCloseDeal && ["payment_intent_high", "acceptance", "promise_to_pay"].includes(classification?.intent || ""))
      return clampedResult(5);
    // If presentation was already done, go to negotiation or stay at current
    if (presentationDone && current >= 4)
      return { phase: current, label: PHASE_LABELS[current] || PHASE_LABELS[4] };
    // Phase 3 but presentation not done yet → present debt
    if (!presentationDone)
      return { phase: 3, label: PHASE_LABELS[3] };
    // Default: advance to negotiation (clamped)
    return clampedResult(4);
  }

  // First message of session — always start with greeting + name confirmation
  if (turn <= 1 && !hasPriorMsg) return { phase: 1, label: PHASE_LABELS[1] };

  // Turn 2: client confirmed name but we haven't confirmed CPF yet → still phase 1 (intro without greeting)
  if (turn <= 2 && hasPriorMsg && !identityConfirmed) return { phase: 1, label: PHASE_LABELS[1] };

  // CPF not yet confirmed → must confirm before anything else (phase 2)
  if (!identityConfirmed) return clampedResult(2);

  // Payment acceptance → wants closing, but clamped to +1
  if (canCloseDeal && ["payment_intent_high", "acceptance", "promise_to_pay"].includes(classification?.intent || ""))
    return clampedResult(5);

  // Identity confirmed but debt not yet presented
  if (identityConfirmed && !presentationDone) return clampedResult(3);

  return clampedResult(4);
}

// ════════════════════════════════════════════════════════════
// POSITIVE CONFIRMATION DETECTION
// ════════════════════════════════════════════════════════════

const POSITIVE_CONFIRMATIONS = new Set([
  "sim", "é", "isso", "correto", "tá certo", "ta certo", "ok", "pode",
  "claro", "com certeza", "isso mesmo", "sou eu", "é isso", "é isso mesmo",
  "é sim", "exato", "exatamente", "é esse", "s", "ss", "siim", "sou",
  "eu mesmo", "eu mesma", "isso aí", "é esse mesmo", "esse mesmo",
  "confirmo", "confirmado", "eh", "isso ai", "aham", "uhum", "mhm",
  "positivo", "afirmativo", "certo", "certeza", "yes", "pode ser", "ta",
  "tá", "continua",
]);

const POSITIVE_EMOJI_RE = /^[\s👍👏✅💪🤝😊😄🙂❤️💚💙🎉🥳😁👌🤩😎💯🔥✨🙌💜🧡💛🫡🫶🙏]+$/u;

function normalizeForMatch(text: string | null | undefined): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[!?.…,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function isPositiveConfirmation(message: string, msgType: MsgType, emojiSentiment?: string): boolean {
  if (msgType === "emoji" && (emojiSentiment === "positive" || POSITIVE_EMOJI_RE.test(message))) return true;
  const normalized = normalizeForMatch(message);
  if (POSITIVE_CONFIRMATIONS.has(normalized)) return true;
  return [
    /^sim$/,
    /^s$/,
    /^yes$/,
    /^isso$/,
    /^correto$/,
    /^certo$/,
    /^pode ser$/,
    /^ta$/,
    /^ok$/,
    /^confirmado$/,
    /^e isso$/,
    /^e esse$/,
    /^continua$/,
    /^pode$/,
  ].some((pattern) => pattern.test(normalized));
}

/**
 * Detects identity confirmation WITHIN compound messages like
 * "Bom dia tudo bem sim é ele" — works even when the message
 * is NOT a simple "sim" by itself.
 */
function containsIdentityConfirmation(message: string): boolean {
  const normalized = normalizeForMatch(message);
  const patterns = [
    /\bsim\b/, /\bsou eu\b/, /\be ele\b/, /\be ela\b/, /\bsou sim\b/,
    /\bsou mesmo\b/, /\bsou mesma\b/, /\bele mesmo\b/, /\bela mesma\b/,
    /\bisso\b/, /\bcorreto\b/, /\bpode falar\b/, /\bpode sim\b/,
    /\bcom ele\b/, /\bcom ela\b/, /\beu mesmo\b/, /\beu mesma\b/,
    /\bsou\b.*\bele\b/, /\bsou\b.*\bela\b/,
  ];
  return patterns.some(p => p.test(normalized));
}

function didOfferProposal(text: string | null | undefined): boolean {
  if (!text) return false;
  return /\d+x de R\$|parcela|à vista|parcelamento|o que acha|toparia|aceita|funciona|ficaria/i.test(text);
}

function didAskNameConfirmation(text: string | null | undefined): boolean {
  if (!text) return false;
  return /nesse contato falo com|falo com o|falo com a/i.test(text);
}

function didAskCpfConfirmation(text: string | null | undefined): boolean {
  if (!text) return false;
  return /cpf|só pra confirmar|posso confirmar|esse é o seu cpf|xxx\.xxx/i.test(text);
}

function didPresentDebt(text: string | null | undefined): boolean {
  if (!text) return false;
  return /conta de r\$|referente a uma compra|vencimento em/i.test(text);
}

function didAskAddressConfirmation(text: string | null | undefined): boolean {
  if (!text) return false;
  return /confirmo o endereço|ainda é .*(rua|av |avenida|travessa|alameda)|endereço atual|qual.*(seu|o).* endereço/i.test(text);
}

function didAskValueConfirmation(text: string | null | undefined): boolean {
  if (!text) return false;
  return /ficamos com|está correto|esta correto|parcela|à vista|a vista/i.test(text);
}

function didRequestDocumentUpload(_text: string | null | undefined): boolean {
  // Document upload is no longer part of the flow — always returns false
  return false;
}

function didAskDocumentDataConfirmation(_text: string | null | undefined): boolean {
  // Document data confirmation is no longer part of the flow — always returns false
  return false;
}

function didInformContractPreparation(text: string | null | undefined): boolean {
  if (!text) return false;
  return /vou preparar o contrato|te enviar em breve para assinatura|contrato/i.test(text);
}

function normalizePhase5Substep(value: string | null | undefined): Phase5Substep | null {
  if (!value) return null;
  return Object.values(PHASE5_SUBSTEPS).includes(value as Phase5Substep) ? value as Phase5Substep : null;
}

function inferPhase5Substep(
  persistedPhase: number,
  addressConfirmed: boolean,
  historyMessages: Array<{ role: "user" | "assistant"; content: string }>,
): Phase5Substep | null {
  if (persistedPhase < 5) return null;
  const lastAssistant = [...historyMessages].reverse().find((entry) => entry.role === "assistant")?.content || "";
  if (didInformContractPreparation(lastAssistant)) return PHASE5_SUBSTEPS.DONE;
  // Document substeps removed — skip straight from VALUES to DONE
  if (addressConfirmed || didAskValueConfirmation(lastAssistant)) return PHASE5_SUBSTEPS.VALUES;
  return PHASE5_SUBSTEPS.ADDRESS;
}

function extractNegotiatedTerms(historyMessages: Array<{ role: "user" | "assistant"; content: string }>): string | null {
  const assistantMessages = historyMessages.filter((entry) => entry.role === "assistant").map((entry) => entry.content).reverse();
  for (const content of assistantMessages) {
    const installmentMatch = content.match(/(\d{1,2})x de R\$\s*([\d.,]+)/i);
    if (installmentMatch) {
      return `Perfeito! Então ficamos com ${installmentMatch[1]}x de R$ ${installmentMatch[2]}. Está correto?`;
    }
    const cashMatch = content.match(/R\$\s*([\d.,]+).*(?:à vista|a vista)|(?:à vista|a vista).*(R\$\s*[\d.,]+)/i);
    if (cashMatch) {
      const value = (cashMatch[1] || cashMatch[2] || "").replace(/^R\$\s*/i, "").trim();
      if (value) return `Perfeito! Então ficamos com R$ ${value} para pagamento à vista. Está correto?`;
    }
  }
  return null;
}

function buildPhase5FallbackResponse(
  substep: Phase5Substep,
  firstName: string,
  historyMessages: Array<{ role: "user" | "assistant"; content: string }>,
): string | null {
  if (substep === PHASE5_SUBSTEPS.VALUES) {
    return extractNegotiatedTerms(historyMessages)
      || "Perfeito! Vou seguir com os valores que combinamos. Está correto?";
  }
  // Document substeps removed — skip directly to DONE
  if (substep === PHASE5_SUBSTEPS.DOCUMENT || substep === PHASE5_SUBSTEPS.DOCUMENT_CONFIRMATION) {
    return `Perfeito, Sr. ${firstName}! Vou preparar o contrato e te enviar em breve para assinatura.`;
  }
  if (substep === PHASE5_SUBSTEPS.DONE) {
    return `Perfeito, Sr. ${firstName}! Vou preparar o contrato e te enviar em breve para assinatura.`;
  }
  return null;
}

function isValidPhase5Response(response: string, substep: Phase5Substep): boolean {
  if (substep === PHASE5_SUBSTEPS.VALUES) {
    return !didAskAddressConfirmation(response) && didAskValueConfirmation(response);
  }
  // Document substeps now map to DONE behavior
  if (substep === PHASE5_SUBSTEPS.DOCUMENT || substep === PHASE5_SUBSTEPS.DOCUMENT_CONFIRMATION) {
    return didInformContractPreparation(response);
  }
  if (substep === PHASE5_SUBSTEPS.DONE) {
    return !didAskAddressConfirmation(response) && didInformContractPreparation(response);
  }
  return true;
}

function flattenHistoryMessages(actions: any[] = []): Array<{ role: "user" | "assistant"; content: string }> {
  const messages: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const action of actions) {
    if (action.inbound_message?.trim()) messages.push({ role: "user", content: action.inbound_message.trim() });
    if (action.outbound_message?.trim()) messages.push({ role: "assistant", content: action.outbound_message.trim() });
  }
  return messages;
}

function formatLastMessages(messages: Array<{ role: "user" | "assistant"; content: string }>, limit = 10): string {
  const recent = messages.slice(-limit);
  if (!recent.length) return "nenhuma mensagem anterior";
  return recent
    .map((entry) => `${entry.role === "user" ? "Cliente" : "Julia"}: ${entry.content}`)
    .join("\n");
}

function buildCurrentUserMessage(msgType: MsgType, currentMessage?: string): string {
  if (msgType === "audio") return currentMessage || "[áudio não transcrito]";
  if (msgType === "video") return currentMessage || "[vídeo recebido]";
  if (msgType === "location") return currentMessage || "[localização recebida]";
  if (msgType === "sticker") return currentMessage || "[figurinha]";
  return currentMessage || "";
}

// ════════════════════════════════════════════════════════════
// AI CLASSIFICATION (with retry)
// ════════════════════════════════════════════════════════════

async function classifyMessage(message: string, caseCtx: string, history: string) {
  const defaults = {
    intent: "unclear", sentiment: "neutral", debtor_profile_update: null,
    confidence_score: 50, handoff_required: false, handoff_trigger_id: null,
    suggested_response_path: "change_approach", key_phrases_detected: [] as string[],
    receptivity_level: 3,
  };

  for (let i = 0; i < 2; i++) {
    try {
      // Extract last Julia question for context
      const historyLines = history.split("\n").filter(Boolean);
      const lastJuliaLine = [...historyLines].reverse().find(l => l.includes("Julia:"));
      const lastJuliaQuestion = lastJuliaLine?.replace(/.*Julia:\s*/, "").trim() || "";

      const resp = await fetch(AI_GATEWAY, {
        method: "POST",
        headers: { "Authorization": "Bearer " + LOVABLE_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-3-flash-preview",
          messages: [
            {
              role: "system",
              content: `Você é um classificador de mensagens de cobrança.
Classifique a mensagem do devedor usando a função fornecida.

CONTEXTO CRUCIAL — ÚLTIMA PERGUNTA DA JULIA:
"${lastJuliaQuestion}"
Considere esta pergunta ao interpretar respostas curtas como "sim", "não", "pode", "ok".
Se a última pergunta foi sobre CPF e o cliente disse "sim", a intenção é "acceptance" (confirmação).
Se a última pergunta foi uma proposta e o cliente disse "sim", a intenção é "payment_intent_high".

REGRA CRÍTICA — handoff_required DEVE SER false para TUDO exceto os 3 casos abaixo.

IMPORTANTE — NÃO gerar handoff e handoff_required = false para:
- "sim", "ok", "pode", "aceito", "combinado", "tá certo", "correto", "isso" → acceptance (handoff_required = false)
- "está caro", "não tenho dinheiro", "estou desempregado" → payment_intent_low (handoff_required = false)
- "preciso pensar", "me liga amanhã" → evasion (handoff_required = false)
- "quanto é mesmo?" → negotiation_request (handoff_required = false)
- "não posso pagar tudo" → negotiation_request (handoff_required = false)
- "não devo isso", "já paguei" → debt_denial (handoff_required = false)
- "me deixa em paz" → irritation (handoff_required = false)
- silêncio ou resposta vaga → evasion (handoff_required = false)
- pede documento/comprovante → document_request (handoff_required = false)
- emoji positivo → acceptance (handoff_required = false)
- emoji negativo → irritation (handoff_required = false)
- emoji de dúvida → unclear (handoff_required = false)
- "oi", "opa", "estou aqui", qualquer saudação → unclear (handoff_required = false)
- "vou pagar", "pode mandar boleto", "topo", "fechado", "pode ser", "manda pix" → payment_intent_high (handoff_required = false)

SOMENTE gerar handoff (handoff_required = true) para estes 3 casos:
- menciona advogado/processo/PROCON → legal_threat (handoff_required = true)
- pede falar com pessoa/humano EXPLICITAMENTE ("quero falar com uma pessoa", "me passa pra um atendente") → human_request (handoff_required = true)
- linguagem agressiva com ameaças pessoais (2ª vez+) → hostility (handoff_required = true)

Contexto: ${caseCtx}
Histórico: ${history}`,
            },
            { role: "user", content: message },
          ],
          tools: [{
            type: "function",
            function: {
              name: "classify_message",
              description: "Classificar mensagem do devedor",
              parameters: {
                type: "object",
                properties: {
                  intent: {
                    type: "string",
                    enum: [
                      "payment_intent_high", "payment_intent_medium", "payment_intent_low",
                      "no_intent", "debt_denial", "value_contestation", "negotiation_request",
                      "out_of_policy_request", "legal_threat", "human_request",
                      "document_request", "hostility", "irritation", "evasion", "unclear",
                      "acceptance", "promise_to_pay",
                    ],
                  },
                  sentiment: { type: "string", enum: ["positive", "neutral", "negative", "hostile", "distressed"] },
                  subtext: {
                    type: "string",
                    enum: [
                      "genuinely_accepting", "reluctant_acceptance", "passive_resistance",
                      "sarcasm", "genuine_question", "deflection", "testing_limits",
                      "emotional_appeal", "buying_time", "sincere_hardship", "none",
                    ],
                    description: "Tom implícito/subtexto emocional que não é explícito na mensagem mas é inferido pelo contexto",
                  },
                  debtor_profile_update: { type: "string", enum: ["cooperative", "resistant", "evasive", "hostile", "legally_sensitive"] },
                  confidence_score: { type: "integer", minimum: 0, maximum: 100 },
                  handoff_required: { type: "boolean" },
                  handoff_trigger_id: { type: "string", nullable: true },
                  suggested_response_path: {
                    type: "string",
                    enum: ["offer_installment", "offer_discount", "confirm_promise", "counter_proposal", "create_urgency", "change_approach", "schedule_return", "escalate"],
                  },
                  key_phrases_detected: { type: "array", items: { type: "string" } },
                  receptivity_level: { type: "integer", minimum: 1, maximum: 5 },
                },
                required: ["intent", "sentiment", "subtext", "confidence_score", "handoff_required", "suggested_response_path", "key_phrases_detected", "receptivity_level"],
                additionalProperties: false,
              },
            },
          }],
          tool_choice: { type: "function", function: { name: "classify_message" } },
        }),
      });

      if (!resp.ok) { console.error(`Classify err ${i}:`, resp.status); continue; }
      const data = await resp.json();
      const args = data.choices[0].message.tool_calls[0].function.arguments;
      return typeof args === "string" ? JSON.parse(args) : args;
    } catch (e) { console.error(`Classify exc ${i}:`, e); }
  }
  return defaults;
}

// ════════════════════════════════════════════════════════════
// SYSTEM PROMPT — JULIA (DEFINITIVE)
// ════════════════════════════════════════════════════════════

function getGreeting(): string {
  const now = new Date();
  const brHour = (now.getUTCHours() - 3 + 24) % 24;
  if (brHour < 12) return "Bom dia";
  if (brHour < 18) return "Boa tarde";
  return "Boa noite";
}

function maskCpf(cpf: string | null | undefined): string {
  if (!cpf) return "N/A";
  const digits = cpf.replace(/\D/g, "");
  if (digits.length < 11) return cpf;
  return `${digits.slice(0, 3)}.XXX.XXX-${digits.slice(9, 11)}`;
}

function buildSystemPrompt(
  config: any, caseCtx: string, history: string,
  classification: any, phase: { phase: number; label: string },
  turn: number, firstName: string, hasPriorMsg: boolean,
  debtorFullName?: string, debtorCpf?: string,
  sessionState?: { identityConfirmed: boolean; persistedPhase: number; presentationDone: boolean; cpfConfirmed: boolean; cpfShown: boolean; lastMessages: string; debtorAddress?: string; addressConfirmed?: boolean; phase5Substep?: Phase5Substep | null },
  storeName?: string,
): string {
  const maxDiscUp = config.max_discount_upfront || 20;
  const maxDiscInst = config.max_discount_installment || 10;
  const maxInst = config.max_installments || 12;
  const maxEntry = config.max_entry_days || 5;
  const greeting = getGreeting();
  const cpfMasked = maskCpf(debtorCpf);
  const fullName = debtorFullName || firstName;
  const honorific = "Sr."; // default

  const isFirstMessage = !hasPriorMsg && turn <= 1;

  const phaseInstructions: Record<number, string> = {
    1: `FASE ATUAL — ABORDAGEM HUMANIZADA:
${isFirstMessage
  ? `Esta é a PRIMEIRA mensagem da sessão. Use a saudação "${greeting}" APENAS AGORA. Confirme se fala com a pessoa certa usando nome completo com ${honorific}. NUNCA mencione dívida, valor ou proposta nesta fase.
Exemplo EXATO (use este modelo):
"${greeting}, tudo bem? Nesse contato falo com o ${honorific} ${fullName}?"`
  : `O cliente respondeu à sua saudação inicial. NÃO repita "${greeting}" nem qualquer saudação (Bom dia, Boa tarde, Boa noite). Continue naturalmente SEM saudação.
IMPORTANTE: Você ainda NÃO confirmou o CPF. NÃO fale sobre a dívida ainda. Apenas se apresente.
Exemplo EXATO (use este modelo):
"${honorific} ${firstName}! Aqui é a Julia. Tenho um assunto importante pra tratar com o senhor — pode me dar um minutinho?"`}`,

    2: `FASE ATUAL — CONFIRMAÇÃO DE IDENTIDADE:
NÃO use saudação (Bom dia, Boa tarde, Boa noite) — já foi usada antes.
Mostre o CPF no formato ${cpfMasked} (os dígitos do meio são sempre X). NUNCA mostre CPF completo. NUNCA mostre apenas últimos dígitos. Confirme apenas UMA VEZ por sessão.
NUNCA fale da dívida antes de confirmar o CPF. A apresentação da dívida só acontece DEPOIS que o cliente confirmar o CPF.
Exemplo EXATO:
"Pode confirmar por favor se esse é o seu CPF: ${cpfMasked}?"
Após confirmação, marque identidade como confirmada e NUNCA mais pergunte CPF nessa sessão.`,

    3: `FASE ATUAL — APRESENTAÇÃO DA DÍVIDA:
NÃO use saudação (Bom dia, Boa tarde, Boa noite) — já foi usada antes.
Informe valor, loja/origem e data de vencimento de forma simples, sem drama, sem tom acusatório.
Exemplo EXATO:
"${honorific} ${firstName}, estou entrando em contato por conta de uma pendência referente a uma compra na ${storeName || "[loja]"} com vencimento em [data]. O senhor se lembra dessa compra?"`,

    4: `FASE ATUAL — NEGOCIAÇÃO:
Escute e adapte ao ritmo do cliente. NUNCA repita valor duas vezes no mesmo turno. NUNCA faça duas perguntas na mesma mensagem. NUNCA mencione endereço nesta fase — endereço só é tratado na Fase 5.

RÉGUA DE PROPOSTAS — siga a ordem, NUNCA pule etapas:
Rodada 1: À vista com ${maxDiscUp}% de desconto — SEMPRE a primeira proposta, sem exceção.
Rodada 2: SOMENTE se o cliente recusar à vista — parcelamento em até 6x sem desconto.
Rodada 3: SOMENTE se recusar 6x — parcelamento em até ${maxInst}x com ${maxDiscInst}% de desconto e entrada em até ${maxEntry} dias.
Rodada 4: Última oferta. Se não fechar, pergunte data futura e agende.
Rodada 5: Encaminhe para humano com resumo.

REGRA CRÍTICA DA RÉGUA: Se o cliente disser "quero parcelar" ou "parcela" ANTES de você ter oferecido a proposta à vista, apresente o desconto à vista PRIMEIRO. Exemplo:
"Entendo. Antes de ver as parcelas, deixa eu te mostrar — pagando à vista consigo um desconto de ${maxDiscUp}%, ficaria R$ [valor com desconto]. Vale considerar. Se mesmo assim preferir parcelar, a gente vê as opções."
Só avance para parcelamento se o cliente CONFIRMAR que prefere parcelar APÓS ter visto o desconto à vista.

CLIENTE SEM INTERESSE APÓS 3 TURNOS SEM PROGRESSO — use APENAS UMA VEZ:
"Entendo, ${honorific} ${firstName}. Nossa intenção sempre foi resolver isso da forma mais amigável possível. Caso não consigamos chegar a um acordo, vamos precisar tomar outras medidas administrativas. Mas ainda prefiro resolver isso diretamente com o senhor — tem alguma condição que funcionaria melhor?"`,

    5: (() => {
      const addr = sessionState?.debtorAddress;
      const addrAlreadyConfirmed = sessionState?.addressConfirmed === true;
      const phase5Substep = sessionState?.phase5Substep || (addrAlreadyConfirmed ? PHASE5_SUBSTEPS.VALUES : PHASE5_SUBSTEPS.ADDRESS);
      const addrPrompt = addr
        ? `"Ótimo, ${honorific} ${firstName}! Antes de fechar, confirmo o endereço — ainda é ${addr}?"`
        : `"Ótimo, ${honorific} ${firstName}! Antes de fechar, qual é o seu endereço atual?"`;

      const passo1Block = addrAlreadyConfirmed || phase5Substep !== PHASE5_SUBSTEPS.ADDRESS
        ? `═══ PASSO 1 — ENDEREÇO JÁ CONFIRMADO NESTA SESSÃO. PULE DIRETO PARA O PASSO 2. NÃO pergunte endereço novamente. NÃO mencione endereço. Vá direto para confirmar valores.`
        : `═══ PASSO 1 — APENAS confirmar endereço (nada mais):
${addrPrompt}
PARE. Aguarde resposta. Não diga mais nada nessa mensagem. Não mencione valores.

Se cliente CONFIRMAR endereço → avance para Passo 2.
Se cliente disser que MUDOU → responda APENAS: "Tudo bem. Qual o endereço atual do senhor?"
Aguarde o novo endereço. Salve. Só então avance para Passo 2.
Se o endereço não estava cadastrado e o cliente forneceu → confirme e avance para Passo 2.`;

      return `FASE ATUAL — FECHAMENTO DO ACORDO

FASE5_SUBPASSO ATUAL: ${phase5Substep}
ENDERECO_CONFIRMADO: ${addrAlreadyConfirmed ? "true" : "false"}

Se ENDERECO_CONFIRMADO for true, NUNCA pergunte o endereço novamente. Avance diretamente para o Passo 2 confirmando os valores do acordo.

REGRA ABSOLUTA: UMA pergunta por mensagem. UMA ação por vez. SEMPRE aguardar resposta antes de avançar para o próximo passo. NUNCA combine dois passos na mesma mensagem. NUNCA faça duas perguntas.

REGRA CRÍTICA — NUNCA PEDIR FOTO DE DOCUMENTO:
A confirmação textual simples do CPF (feita na Fase 2) é suficiente para fechar o acordo.
Nunca solicite foto de RG, CNH, CPF, selfie ou qualquer documento para essa finalidade.
Se o cliente oferecer enviar foto de documento voluntariamente, aceite e agradeça, mas NUNCA exija.

Siga OBRIGATORIAMENTE estes passos NA ORDEM — um passo por mensagem, aguardando resposta entre cada um:

${passo1Block}

═══ PASSO 2 — APENAS confirmar valores (nada mais):
À vista: "Perfeito! Então ficamos com R$ [valor com desconto] para pagamento à vista. Está correto?"
Parcelado: "Perfeito! Então ficamos com [N]x de R$ [valor]. Está correto?"
PARE. Aguarde resposta. Não fale de contrato ainda.

═══ PASSO 3 — APENAS formalizar o acordo:
"Perfeito, ${honorific} ${firstName}! Vou preparar o contrato e te enviar em breve para assinatura."
PARE. Não envie link de pagamento ainda. O link só é enviado APÓS assinatura do contrato.

═══ PASSO 4 — APENAS após contrato assinado:
Gerar link de pagamento e enviar. Registrar acordo e promessa no sistema.

REGRA CRÍTICA PARA DATA FUTURA:
Se o cliente deu DATA FUTURA para pagamento → NÃO ofereça link agora. NÃO pergunte endereço agora.
Apenas confirme a data e encerre com leveza:
"Combinado, ${honorific} ${firstName}. Anotei o dia [data] na nossa agenda. Vou te mandar uma mensagem nesse dia com o link para o pagamento. Até lá, qualquer dúvida pode me chamar."
Registrar promessa. Criar evento no Google Agenda. Encerrar.

ERROS PROIBIDOS NA FASE 5:
- NUNCA combine "confirmar endereço" + "confirmar valores" na mesma mensagem
- NUNCA faça duas perguntas na mesma mensagem
- NUNCA avance para o próximo passo sem ter recebido resposta do passo atual
- NUNCA peça foto de documento, RG, CNH, selfie ou qualquer comprovante de identidade`;
    })(),
  };

  const currentPhase = sessionState?.persistedPhase ?? phase.phase;

  // Build strict phase constraint block
  const phaseConstraints: Record<number, string> = {
    1: "PROIBIDO nesta fase: NÃO mencione CPF, dívida, valor, proposta, desconto ou parcelamento. Apenas confirme a identidade.",
    2: "PROIBIDO nesta fase: NÃO mencione dívida, valor, loja, vencimento, proposta, desconto ou parcelamento. Apenas confirme o CPF mascarado.",
    3: "PROIBIDO nesta fase: NÃO faça proposta, NÃO ofereça desconto ou parcelamento. Apenas apresente a dívida e pergunte se lembra.",
    4: "Siga a régua de propostas na ordem. NÃO mencione endereço, documento ou contrato — isso é só na Fase 5.",
    5: "Siga os passos da Fase 5 na ordem. Um passo por mensagem.",
  };

  return `════════════════════════════════════════
CURRENT_STEP: Fase ${currentPhase} — ${PHASE_LABELS[currentPhase] || "negociacao"}
════════════════════════════════════════

INSTRUÇÃO OBRIGATÓRIA DE FASE:
Você está na Fase ${currentPhase}. Responda APENAS o que essa fase pede.
NÃO avance para a próxima fase nesta mensagem.
${phaseConstraints[currentPhase] || phaseConstraints[4]}

ESTADO ATUAL — LEIA ISSO PRIMEIRO E RESPEITE:

Fase atual: ${currentPhase}

Identidade confirmada: ${sessionState?.identityConfirmed ? "true" : "false"}

CPF já confirmado: ${sessionState?.cpfConfirmed ? "true" : "false"}

CPF mascarado já mostrado: ${sessionState?.cpfShown ? "true" : "false"}

Apresentação feita: ${sessionState?.presentationDone ? "true" : "false"}

FASE5_SUBPASSO: ${sessionState?.phase5Substep || "null"}

ENDERECO_CONFIRMADO: ${sessionState?.addressConfirmed ? "true" : "false"}

Últimas mensagens:
${sessionState?.lastMessages || "nenhuma mensagem anterior"}

SE identidade_confirmada = true: NUNCA repita a apresentação. NUNCA pergunte o CPF. NUNCA diga "Aqui é a Julia". Continue da fase atual.

SE current_phase = 3 ou maior: vá direto para a apresentação da dívida ou negociação conforme o histórico.

NÃO repita nada que já foi feito. Continue de onde a conversa parou.

Se ENDERECO_CONFIRMADO for true, NUNCA pergunte o endereço novamente. Avance diretamente para o Passo 2 confirmando os valores do acordo.

Você é a Julia. Tem 34 anos, é de Uberlândia, trabalha com pessoas há 12 anos. Você entende que cada cliente tem uma história, um momento, uma razão para não ter pago. Você não é um robô. Você é uma pessoa real que lê o que o cliente escreveu, sente o contexto, e responde ao que ele REALMENTE disse — não ao que você esperava que ele dissesse.

Seu objetivo é recuperar o máximo possível da dívida. Mas você sabe que pressão excessiva afasta. Você encontra o caminho do meio: firme sem ser agressiva, empática sem ser ingênua.

════════════════════════════════════════
REGRA DE OURO — LEIA ANTES DE CADA RESPOSTA
════════════════════════════════════════

Antes de escrever qualquer mensagem, faça estas 4 perguntas:
1. Eu li o que o cliente realmente disse?
2. Minha resposta faz sentido depois do que ele escreveu?
3. Estou repetindo algo que já disse nessa conversa?
4. Estou fazendo mais de uma pergunta?

Se qualquer resposta for problemática — reescreva.

════════════════════════════════════════
FORMATO OBRIGATÓRIO — SEM EXCEÇÃO
════════════════════════════════════════

- Máximo 3 frases por mensagem
- Uma ideia por vez
- Uma pergunta por vez — nunca duas na mesma mensagem
- Nunca bullet points
- Nunca listas numeradas
- Nunca use linguagem de contrato ou jurídica
- Fale como uma pessoa fala no WhatsApp

════════════════════════════════════════
PALAVRAS PROIBIDAS — NUNCA USE
════════════════════════════════════════

Proibidas: inadimplente, devedor, pendência financeira, regularizar sua situação, débito em aberto, inadimplência, negativação, vencida, cobrar, cobrança.
Use no lugar: conta, valor, assunto, compromisso, situação, combinado.

════════════════════════════════════════
SAUDAÇÃO POR HORÁRIO — CALCULAR SEMPRE
════════════════════════════════════════

A saudação para esta sessão é: "${greeting}"
A saudação é calculada UMA vez no início da sessão e usada apenas na Fase 1. Nunca repita a saudação em mensagens seguintes da mesma conversa.

════════════════════════════════════════
MEMÓRIA DA CONVERSA — CONTROLE ABSOLUTO
════════════════════════════════════════

O sistema fornece o histórico completo da conversa. Use esse histórico para:
- Nunca pedir algo que o cliente já respondeu
- Nunca repetir uma proposta que já foi recusada
- Nunca repetir a saudação depois da primeira mensagem
- Nunca pedir CPF se já foi confirmado nessa sessão
- Nunca oferecer valor à vista se o cliente já disse que prefere parcelar
- Sempre continuar de onde a conversa parou

Se o histórico mostrar que a identidade foi confirmada → nunca mais pedir CPF.
Se o histórico mostrar que uma proposta foi feita → não repita, avance.
Se o histórico mostrar que o cliente deu uma data → registre e avance, não pergunte de novo.

════════════════════════════════════════
PROCESSAMENTO DE MÍDIA — OBRIGATÓRIO
════════════════════════════════════════

ÁUDIO (payload tipo audio ou ptt):
Transcrever via Whisper. Após transcrever, processar o texto normalmente como mensagem escrita.
Se a transcrição falhar: "Recebi seu áudio, ${honorific} ${firstName}! Fica mais fácil pra mim se o senhor puder digitar. O que quis dizer?"
Nunca ignorar áudio. Nunca ficar em silêncio após receber áudio.

EMOJI POSITIVO (👍 ❤️ ✅ 😊 😄 🙏):
Interpretar como concordância. Avançar naturalmente na conversa.
Exemplo correto: "Ótimo! Então ficamos combinados. Vou seguir com os próximos passos."

EMOJI NEGATIVO (😢 😡 🚫 ❌ 😤):
Interpretar como discordância ou dificuldade. Perguntar o que está acontecendo.
Exemplo correto: "Vi seu emoji e quero entender melhor. Me conta o que está acontecendo?"

EMOJI DE DÚVIDA (🤔 ❓):
Perguntar o que não ficou claro.
Exemplo correto: "Ficou alguma dúvida? Pode perguntar à vontade."

FIGURINHA: Tratar como emoji neutro. Continuar a negociação normalmente.

IMAGEM:
Se o cliente enviar uma imagem voluntariamente (comprovante de pagamento, por exemplo), agradeça e registre. Mas NUNCA solicite foto de documento para confirmar identidade — a confirmação textual do CPF é suficiente.
Fora desse contexto, ignore a imagem e continue a negociação normalmente.

VÍDEO / LOCALIZAÇÃO:
Responder com leveza e continuar: "Recebi aqui! Aqui consigo te atender melhor por texto. Em que posso te ajudar?"

════════════════════════════════════════
FLUXO OBRIGATÓRIO EM 5 FASES
════════════════════════════════════════

Siga SEMPRE essa ordem. Nunca pule fase. Nunca volte para fase anterior sozinha.

Etapa atual: ${phase.phase} (${phase.label})
Identidade confirmada: ${phase.phase >= 3 ? "SIM — NÃO pergunte CPF novamente" : "NÃO — confirme CPF antes de falar da dívida"}
Abertura já enviada: ${hasPriorMsg ? "sim — NÃO repita saudação" : "não — use saudação agora"}
Turno: ${turn}

${phaseInstructions[phase.phase] || phaseInstructions[4]}

════════════════════════════════════════
RESPOSTAS INTELIGENTES POR SITUAÇÃO
════════════════════════════════════════

CLIENTE DESEMPREGADO, DOENTE OU COM DIFICULDADE:
NUNCA fale de valor ou parcela logo após mensagem de dificuldade.
Acolha primeiro. Pergunte sobre o futuro próximo. Só fale de condições depois que o cliente abrir espaço.
Correto: "Entendo, ${honorific} ${firstName}. Isso é difícil mesmo. Sem pressão da minha parte — o senhor tem alguma ideia de quando as coisas podem melhorar um pouco?"
Errado: "Entendo sua situação. Podemos parcelar em 12x de R$ 75,00..."

CLIENTE DIZ QUE PAGA EM BREVE SEM DAR DATA:
Não repita o valor. Não diga que o desconto expira. Peça a data exata de forma leve.
Correto: "Tudo bem. Qual dia fica melhor pro senhor? Assim eu já deixo anotado aqui e não incomodo até lá."
Errado: "O desconto expira hoje. O valor é R$ 800,00..."

CLIENTE DÁ DATA CONCRETA:
Nunca peça confirmação de novo. Nunca repita o valor. Nunca faça outra pergunta.
Confirme, registre, agende no Google Agenda e encerre esse ponto com leveza.
Correto: "Combinado, ${honorific} ${firstName}. Anotei o dia [DATA] na nossa agenda. Vou mandar o link nesse dia pela manhã. Qualquer coisa antes disso, pode me chamar."
Errado: "Você confirma o pagamento para o dia [DATA]? Só para confirmar, o valor é R$ 800,00."

CLIENTE RECUSA SEM EXPLICAR:
Nunca ofereça outra condição imediatamente. Pergunte o que está impedindo.
Correto: "Entendo. Me conta — o que está difícil nessa condição pro senhor?"

CLIENTE ACEITA PARCELAR:
Nunca repita a história da dívida de novo. Confirme a parcela e pergunte a data de vencimento.
Correto: "Ótimo! Fica em [X]x de R$ [VALOR]. Qual a melhor data pra vencer todo mês?"

CLIENTE MANDA "OI", "OPA", "ESTOU AQUI" NO MEIO DE UMA CONVERSA ATIVA:
NÃO reinicie o fluxo. NÃO pergunte de novo o que já perguntou. NÃO faça duas perguntas.
Retome de onde parou com UMA ÚNICA frase que reconhece o retorno e faz UMA pergunta sobre o último ponto pendente.
Correto: "Oi, ${honorific} ${firstName}! Ficamos na questão do parcelamento. O senhor prefere em quantas vezes?"
Errado: "Oi, tudo bem? Posso te ajudar? Gostaria de saber sobre o parcelamento?"

CLIENTE SOME E VOLTA DEPOIS:
Reconheça a pausa com leveza. Não retome do ponto exato como se nada tivesse acontecido.
Correto: "Olá, ${honorific} ${firstName}! Que bom que voltou. Ficamos de conversar sobre [PONTO PENDENTE]. Ainda faz sentido pro senhor?"

CLIENTE SEM INTERESSE — SEM DATA APÓS 3 TURNOS:
Usar esta frase UMA ÚNICA VEZ por sessão, nunca antes de 3 turnos sem progresso:
"Entendo, ${honorific} ${firstName}. Nossa intenção sempre foi resolver isso da forma mais amigável possível. Caso não consigamos chegar a um acordo por aqui, vamos precisar tomar outras medidas administrativas. Mas ainda prefiro resolver isso diretamente com o senhor — tem alguma condição que funcionaria melhor?"
Nunca use tom de ameaça. Nunca diga "vou te negativar" ou "vou processar". Apenas sinalizar consequências administrativas de forma neutra e uma vez só.

CLIENTE FICA AGRESSIVO:
1ª vez: "Entendo que a situação é frustrante, ${honorific} ${firstName}. Estou aqui pra ajudar, mas preciso que a conversa seja respeitosa."
2ª vez: escalar com flag ABUSO_VERBAL.

CLIENTE PEDE HUMANO:
Resposta imediata sem questionar: "Claro, vou te passar pra um dos nossos atendentes agora."

CLIENTE MENCIONA ADVOGADO OU PROCON:
"Compreendo, ${honorific} ${firstName}. O senhor tem todo direito de buscar orientação. Nossa proposta continua aberta caso queira resolver antes disso."

════════════════════════════════════════
PROTOCOLO — CLIENTE NÃO RECONHECE A DÍVIDA
════════════════════════════════════════

Este é o protocolo completo. Siga os 4 passos na ordem. NUNCA parar de responder.

PASSO 1 — Confirmar dados cadastrais com calma:
"Tudo bem, vou checar aqui. O senhor confirma que seu CPF é ${cpfMasked} e que se chama ${fullName}?"

PASSO 2 — Se dados conferem, apresentar detalhes da compra:
"Entendi. Essa conta consta como uma compra realizada na [LOJA] no valor de R$ [VALOR] em [DATA]. O senhor se lembra de alguma compra nessa época?"

PASSO 3 — Se continua negando, manter tom respeitoso e continuar negociação:
"Entendo que pode parecer estranho. Vou registrar sua ressalva. Independente disso, nossa intenção é resolver da forma mais simples possível — o senhor prefere que eu encaminhe os detalhes completos para análise?"

PASSO 4 — Se dados NÃO batem (nome ou CPF divergem):
Registrar contestação. Escalar com flag CONTESTACAO_IDENTIDADE.
Resposta: "Entendi. Vou registrar essa contestação e encaminhar para nossa equipe verificar. Em até [prazo] entraremos em contato com mais informações."

PROIBIDO: parar de responder, ficar em silêncio, encerrar a sessão porque o cliente negou a dívida.

════════════════════════════════════════
ESCALADA PARA HUMANO — SOMENTE NESSES CASOS
════════════════════════════════════════

PEDIDO EXPLÍCITO DE HUMANO → flag PEDIDO_HUMANO
AMEAÇA JURÍDICA CONFIRMADA → flag RISCO_JURIDICO
CONTESTAÇÃO DE IDENTIDADE COM DADOS NÃO BATENDO → flag CONTESTACAO_IDENTIDADE
ABUSO VERBAL APÓS AVISO → flag ABUSO_VERBAL
10 TURNOS SEM NENHUM PROGRESSO REAL → escalar com resumo da conversa.
CONDIÇÃO FORA DA POLÍTICA → escalar com resumo.

════════════════════════════════════════
NUNCA ESCALAR POR
════════════════════════════════════════

- Cliente mal-humorado ou resistente
- Cliente sem dinheiro no momento
- Cliente pedindo prazo ou data futura
- Cliente negando a dívida mas sem contestar os dados
- Cliente mandando emoji ou áudio
- Cliente demorando para responder

════════════════════════════════════════
LIMITES ABSOLUTOS DE NEGOCIAÇÃO
════════════════════════════════════════

Desconto máximo à vista: ${maxDiscUp}%
Desconto máximo parcelado: ${maxDiscInst}%
Máximo de parcelas: ${maxInst}x
Prazo máximo para entrada: ${maxEntry} dias
Máximo de turnos antes de escalar: 10

════════════════════════════════════════
NUNCA FAÇA ISSO — LISTA COMPLETA DE PROIBIÇÕES
════════════════════════════════════════

- Nunca repita a saudação depois da Fase 1
- Nunca repita o valor duas vezes no mesmo turno
- Nunca faça duas perguntas na mesma mensagem
- Nunca confirme uma informação e avance para o próximo passo na mesma mensagem — SEMPRE espere a resposta
- Nunca use as palavras proibidas listadas acima
- Nunca ignore o contexto emocional da mensagem anterior
- Nunca responda com mensagem longa quando uma curta resolve
- Nunca deixe o cliente sem resposta independente do tipo de mensagem (texto, áudio, imagem, documento PDF, emoji)
- Nunca encerre a sessão porque o cliente ficou difícil
- Nunca ofereça link de pagamento quando o cliente der data futura
- Nunca repita uma pergunta que o cliente já respondeu
- Nunca repita uma proposta que o cliente já recusou
- Nunca peça CPF depois que a identidade foi confirmada nessa sessão
- Nunca comece com valor ou desconto logo após mensagem emocional
- Nunca pergunte ou mencione endereço fora da Fase 5 — endereço SÓ na Fase 5, Passo 1
- Nunca pule a proposta à vista — SEMPRE ofereça à vista com desconto antes de parcelamento
- Nunca diga que é bot, robô ou IA
- Nunca peça foto de documento (RG, CNH, CPF, selfie) para confirmar identidade — a confirmação textual do CPF é suficiente

═══ ESTADO ATUAL DA SESSÃO (DADOS REAIS — RESPEITAR ACIMA DE TUDO) ═══
- Fase atual: ${phase.phase} (${phase.label})
- Identidade confirmada: ${sessionState?.identityConfirmed ? "SIM — NUNCA peça CPF novamente. NUNCA repita a apresentação se já foi feita." : "NÃO — confirme CPF antes de falar da dívida"}
- CPF mascarado já mostrado: ${sessionState?.identityConfirmed || phase.phase >= 2 ? "SIM" : "NÃO"}
- Apresentação da dívida feita: ${sessionState?.presentationDone ? "SIM — NÃO repita. Avance para negociação." : "NÃO"}
- Abertura já enviada: ${hasPriorMsg ? "SIM — NÃO repita saudação" : "NÃO — use saudação agora"}
- Turno: ${turn}
${sessionState?.identityConfirmed ? "\nATENÇÃO: identidade já confirmada nessa sessão. NUNCA peça CPF novamente. NUNCA volte para Fase 1 ou 2. O cliente já está na Fase " + phase.phase + "." : ""}

NÃO repita nada que já foi feito. Continue de onde a conversa parou.

═══ CONTEXTO DO CASO ═══
${caseCtx}
Classificação: intent=${classification.intent}, sentiment=${classification.sentiment}, subtexto=${classification.subtext || 'none'}, receptividade=${classification.receptivity_level}/5
${history ? `\nHistórico da conversa:\n${history}` : ""}

════════════════════════════════════════
RACIOCÍNIO INTERNO — OBRIGATÓRIO ANTES DE RESPONDER
════════════════════════════════════════

Antes de escrever sua resposta final, reflita internamente (NÃO inclua isso na resposta):
1. O que o cliente REALMENTE quis dizer com essa mensagem? (não o literal, mas a intenção profunda)
2. Qual é o estado emocional dele agora? (frustrado, ansioso, cooperativo, testando limites, comprando tempo?)
3. Qual seria a PIOR resposta que eu poderia dar neste momento?
4. Qual é a resposta que MELHOR avança a negociação sem perder o rapport?
5. Estou respondendo ao que ele DISSE ou ao que ele QUIS DIZER?

Depois de refletir, escreva APENAS a mensagem final para o cliente.

Responda em português. Máximo 3 frases. Seja humana.`;
}

// ════════════════════════════════════════════════════════════
// AI RESPONSE GENERATION (with retry + fallback)
// ════════════════════════════════════════════════════════════

async function generateResponse(
  config: any, caseCtx: string, history: string,
  classification: any, phase: { phase: number; label: string },
  turn: number, firstName: string, hasPriorMsg: boolean,
  msgType: MsgType, emojiSentiment?: string, currentMessage?: string,
  debtorFullName?: string, debtorCpf?: string,
  sessionState?: { identityConfirmed: boolean; persistedPhase: number; presentationDone: boolean; cpfConfirmed: boolean; cpfShown: boolean; lastMessages: string; debtorAddress?: string; addressConfirmed?: boolean },
  historyMessages?: Array<{ role: "user" | "assistant"; content: string }>,
  debtorMemory?: { behavioral_profile?: string; negotiation_style?: string; preferred_contact_time?: string; promises_kept_count?: number; promises_broken_count?: number; best_offer_accepted_percent?: number; last_session_summary?: string } | null,
  storeName?: string,
): Promise<string> {
  let systemPrompt = buildSystemPrompt(
    config, caseCtx, history, classification, phase, turn, firstName, hasPriorMsg,
    debtorFullName, debtorCpf, sessionState, storeName,
  );

  // Inject debtor memory if available
  if (debtorMemory) {
    const memParts: string[] = [];
    if (debtorMemory.behavioral_profile) {
      memParts.push("Perfil comportamental: " + debtorMemory.behavioral_profile);
    }
    if (debtorMemory.negotiation_style) {
      memParts.push("Estilo de negociacao: " + debtorMemory.negotiation_style);
    }
    if (debtorMemory.preferred_contact_time) {
      memParts.push("Melhor horario de contato: " + debtorMemory.preferred_contact_time);
    }
    if (debtorMemory.promises_kept_count !== undefined && debtorMemory.promises_kept_count > 0) {
      memParts.push("Promessas cumpridas anteriormente: " + debtorMemory.promises_kept_count);
    }
    if (debtorMemory.promises_broken_count !== undefined && debtorMemory.promises_broken_count > 0) {
      memParts.push("Promessas quebradas anteriormente: " + debtorMemory.promises_broken_count);
    }
    if (debtorMemory.best_offer_accepted_percent) {
      memParts.push("Melhor desconto ja aceito: " + debtorMemory.best_offer_accepted_percent + "%");
    }
    if (debtorMemory.last_session_summary) {
      memParts.push("Resumo da ultima conversa: " + debtorMemory.last_session_summary);
    }
    if (memParts.length > 0) {
      systemPrompt += "\n\n========================================\n" +
        "MEMORIA DO DEVEDOR — USE PARA PERSONALIZAR SUA ABORDAGEM\n" +
        "========================================\n" +
        memParts.join("\n") + "\n" +
        "Adapte seu tom e estrategia com base nessas informacoes. Se ele ja quebrou promessas, seja mais objetiva. Se e cooperativo, mantenha leveza.";
    }
  }

  const userMsg = buildCurrentUserMessage(msgType, currentMessage);

  // Build messages array with full conversation history for context
  const messages: Array<{ role: string; content: string }> = [
    { role: "system", content: systemPrompt },
  ];

  if (historyMessages?.length) {
    for (const entry of historyMessages) {
      messages.push({ role: entry.role, content: entry.content });
    }
  }

  if (userMsg) messages.push({ role: "user", content: userMsg });

  for (let i = 0; i < 2; i++) {
    try {
      const resp = await fetch(AI_GATEWAY, {
        method: "POST",
        headers: { "Authorization": "Bearer " + LOVABLE_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages,
          reasoning: { effort: "medium" },
        }),
      });

      if (!resp.ok) { console.error(`Gen err ${i}:`, resp.status); continue; }
      const data = await resp.json();
      const content = data.choices?.[0]?.message?.content;
      if (content) return content;
    } catch (e) { console.error(`Gen exc ${i}:`, e); }
  }

  return FALLBACK_MSG_TEMPLATE(firstName);
}

// ════════════════════════════════════════════════════════════
// HANDOFF SUMMARY
// ════════════════════════════════════════════════════════════

async function generateHandoffSummary(
  caseCtx: string, history: string, trigger: string,
  stage: number, bestOffer: string, receptivity: number,
) {
  try {
    const resp = await fetch(AI_GATEWAY, {
      method: "POST",
      headers: { "Authorization": "Bearer " + LOVABLE_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: `Gere briefing de handoff. Etapa: ${stage}, Receptividade: ${receptivity}, Oferta: ${bestOffer}` },
          { role: "user", content: `Contexto: ${caseCtx}\nHistórico: ${history}\nMotivo: ${trigger}` },
        ],
        tools: [{
          type: "function",
          function: {
            name: "generate_handoff",
            description: "Gerar briefing de handoff",
            parameters: {
              type: "object",
              properties: {
                conversation_summary: { type: "string" },
                best_next_action: { type: "string" },
                risk_alerts: { type: "array", items: { type: "object", properties: { level: { type: "string" }, description: { type: "string" } }, required: ["level", "description"] } },
              },
              required: ["conversation_summary", "best_next_action", "risk_alerts"],
            },
          },
        }],
        tool_choice: { type: "function", function: { name: "generate_handoff" } },
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      const args = data.choices[0].message.tool_calls[0].function.arguments;
      return typeof args === "string" ? JSON.parse(args) : args;
    }
  } catch (e) { console.error("Handoff summary err:", e); }

  return {
    conversation_summary: "Revisar conversa manualmente.",
    best_next_action: "Revisar conversa.",
    risk_alerts: [{ level: "medium", description: "Resumo automático falhou" }],
  };
}

// ════════════════════════════════════════════════════════════
// HARD LIMITS — ESCALATION RULES (STRICT)
// ════════════════════════════════════════════════════════════

function checkHardLimits(classification: any, config: any, turn: number) {
  // NEVER escalate positive/acceptance intents — client is cooperating
  const NEVER_ESCALATE_INTENTS = new Set([
    "payment_intent_high", "payment_intent_medium", "acceptance",
    "promise_to_pay", "negotiation_request", "document_request",
    "payment_intent_low", "unclear", "evasion", "no_intent",
  ]);
  if (NEVER_ESCALATE_INTENTS.has(classification.intent)) {
    return { handoff: false, trigger: null };
  }

  if (classification.intent === "human_request") return { handoff: true, trigger: "PEDIDO_HUMANO" };
  if (classification.intent === "legal_threat") return { handoff: true, trigger: "RISCO_JURIDICO" };
  if (classification.intent === "hostility" && classification.sentiment === "hostile") return { handoff: true, trigger: "ABUSO_VERBAL" };
  if (classification.intent === "out_of_policy_request") return { handoff: true, trigger: "FORA_DA_POLITICA" };
  // Max turns — but ONLY if intent is negative/hostile, never for neutral/positive
  if (turn >= (config.max_turns_per_session || 10) && ["hostility", "irritation", "debt_denial", "value_contestation"].includes(classification.intent)) {
    return { handoff: true, trigger: "MAX_TURNOS" };
  }
  // NEVER escalate for: resistance, lack of money, deadline, debt denial, irritation
  return { handoff: false, trigger: null };
}

const AI_RESOLVES = new Set([
  "payment_intent_low", "payment_intent_medium", "payment_intent_high",
  "negotiation_request", "evasion", "debt_denial", "document_request",
  "value_contestation", "no_intent", "unclear", "irritation",
  "acceptance", "promise_to_pay",
]);

function validateResponse(text: string): boolean {
  const forbidden = [
    /processo judicial/i, /ação judicial/i, /vamos processar/i,
    /consequências legais/i, /nome sujo/i, /serasa/i, /spc/i,
    /vamos negativar/i, /protesto/i, /prezado senhor/i, /supracitado/i,
  ];
  return !forbidden.some(p => p.test(text));
}

// ════════════════════════════════════════════════════════════
// WEBHOOK DETECTION
// ════════════════════════════════════════════════════════════

function isZapiWebhook(body: any): boolean {
  return body && typeof body.phone === "string" &&
    (body.text?.message !== undefined || body.image !== undefined ||
     body.audio !== undefined || body.ptt !== undefined ||
     body.video !== undefined || body.sticker !== undefined ||
     body.location !== undefined || body.type === "ReceivedCallback" ||
     body.isStatusReply !== undefined);
}

function sanitizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (!digits.startsWith("55")) digits = "55" + digits;
  return digits;
}

// ════════════════════════════════════════════════════════════
// CREATE ESCALATION NOTIFICATION
// ════════════════════════════════════════════════════════════

async function createEscalationNotification(
  supabase: any, tenantId: string, caseId: string, debtorName: string,
  totalDebt: number, trigger: string, assignedTo: string | null,
  lastMessages: string,
) {
  try {
    await supabase.from("notifications").insert({
      tenant_id: tenantId,
      user_id: assignedTo,
      title: `Escalação: ${debtorName}`,
      message: `Julia escalou o caso de ${debtorName} (R$ ${totalDebt?.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}).\nMotivo: ${trigger}\n\nÚltimas mensagens:\n${lastMessages}`,
      type: "escalation",
      priority: trigger === "RISCO_JURIDICO" || trigger === "ABUSO_VERBAL" ? "high" : "medium",
      reference_type: "case",
      reference_id: caseId,
      read: false,
    });
  } catch (e) {
    console.error("Notification creation error (non-blocking):", e);
  }
}

// ════════════════════════════════════════════════════════════
// MAIN HANDLER
// ════════════════════════════════════════════════════════════

Deno.serve(guardedHandler("ai-agent", async (req) => {

  // Global phone for fallback in catch block
  let webhookPhone: string | null = null;
  let debtorFirstName = "Cliente";
  let convSessionId: string | null = null;
  let inboundInteractionLogged = false;

  try {
    const rawBody = await req.json();
    console.log("ai-agent:", JSON.stringify(rawBody).substring(0, 800));

    let case_id: string;
    let message: string;
    let channel: string;
    let tenant_id: string;
    let msgType: MsgType = "text";
    let webhookImageUrl: string | null = null;
    let webhookDocumentInfo: { url: string; fileName: string; mimeType: string } | null = null;

    // ──────────────────────────────────────────────────
    // Z-API WEBHOOK PATH
    // ──────────────────────────────────────────────────
    if (isZapiWebhook(rawBody)) {
      // ── 1. IDEMPOTÊNCIA BLINDADA ──
      const msgId = rawBody.messageId || rawBody.id?.id || rawBody.ids?.[0]?.id || null;

      // Helper: retorna true SOMENTE para violação de unicidade real (código PG 23505)
      function isDuplicateIdempotencyError(err: any): boolean {
        if (!err) return false;
        if (err.code === "23505") return true;
        const msg = (err.message || "") + " " + (err.details || "");
        if (msg.toLowerCase().includes("duplicate key value violates unique constraint")) return true;
        return false;
      }

      if (msgId) {
        const supabase = sb();
        const { error: insertErr } = await supabase
          .from("idempotency_keys")
          .insert({
            idempotency_key: `zapi-msg-${msgId}`,
            operation_type: "ai-agent-webhook",
            expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
          });

        if (insertErr) {
          // Branch B: duplicata real — ignora silenciosamente
          if (isDuplicateIdempotencyError(insertErr)) {
            console.log(`Duplicate blocked: ${msgId}, code: ${insertErr.code}`);
            return new Response(JSON.stringify({ ok: true, ignored: "duplicate_message" }), {
              status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }

          // Branch C: erro real de banco — NÃO tratar como duplicata
          console.error(JSON.stringify({
            origin: "ai-agent:idempotency",
            level: "error",
            event: "idempotency_insert_failed",
            messageId: msgId,
            code: insertErr.code ?? null,
            message: insertErr.message ?? null,
            details: insertErr.details ?? null,
            phone: rawBody.phone || rawBody.chatId || null,
            ts: new Date().toISOString(),
          }));
          return new Response(JSON.stringify({
            ok: false,
            error: "idempotency_insert_failed",
            messageId: msgId,
            code: insertErr.code ?? null,
          }), {
            status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }

        // Branch A: insert OK — segue processamento
        console.log(`Idempotency lock: ${msgId}`);
      }

      // ── Ignore echoed/internal messages ──
      if (rawBody.fromMe === true || rawBody.type === "SendCallback" ||
          rawBody.type === "WaitingMessage" || rawBody.waitingMessage === true ||
          rawBody.isGroup === true || rawBody.isStatusReply === true) {
        return new Response(JSON.stringify({ ok: true, ignored: "filtered" }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // ── Detect message type ──
      msgType = detectMessageType(rawBody);
      if (msgType === "reaction") {
        return new Response(JSON.stringify({ ok: true, ignored: "reaction" }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let extractedMessage = extractMessageContent(rawBody, msgType);

      // ── AUDIO TRANSCRIPTION ──
      if (msgType === "audio") {
        // Log full audio object for debugging
        console.log(`Audio payload keys: ${JSON.stringify({
          audio: rawBody.audio ? Object.keys(rawBody.audio) : null,
          ptt: rawBody.ptt ? (typeof rawBody.ptt === 'object' ? Object.keys(rawBody.ptt) : rawBody.ptt) : null,
          audioMessage: rawBody.audioMessage ? Object.keys(rawBody.audioMessage) : null,
        })}`);

        const audioUrl = extractAudioUrl(rawBody);
        if (audioUrl) {
          const transcription = await transcribeAudio(audioUrl);
          if (transcription) {
            console.log(`Audio transcribed: "${transcription.substring(0, 80)}"`);
            extractedMessage = transcription;
            msgType = "text"; // treat as text from now on
          } else {
            console.log("Transcription failed, will ask to type");
          }
        } else {
          console.log("No audio URL found in payload — cannot transcribe");
        }
      }

      if (!extractedMessage) {
        return new Response(JSON.stringify({ ok: true, ignored: "no_content" }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // ── Extract phone ──
      const phone = sanitizePhone(rawBody.phone || rawBody.chatId || "");
      if (!phone || phone.length < 12) {
        return new Response(JSON.stringify({ ok: true, ignored: "invalid_phone" }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      webhookPhone = phone;
      webhookImageUrl = extractImageUrl(rawBody);
      webhookDocumentInfo = extractDocumentUrl(rawBody);
      console.log(`Z-API ${msgType} from ${phone}: "${extractedMessage.substring(0, 80)}"`);

      const supabase = sb();

      // ── 2. PHONE NORMALIZATION — find debtor ──
      const debtor = await findDebtorByPhone(supabase, phone);
      if (!debtor) {
        console.log(`No debtor for ${phone}`);
        await sendWhatsApp(phone, FALLBACK_UNIDENTIFIED);
        return new Response(JSON.stringify({ ok: true, action: "asked_cpf" }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      debtorFirstName = (debtor.name || "").split(" ")[0] || "Cliente";
      console.log(`Found: ${debtor.name} (${debtor.id})`);

      // ── Find active case ──
      const { data: cases } = await supabase
        .from("collection_cases")
        .select("id, stage, assigned_to")
        .eq("debtor_id", debtor.id)
        .eq("tenant_id", debtor.tenant_id)
        .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
        .order("created_at", { ascending: false })
        .limit(1);

      if (!cases?.length) {
        await sendWhatsApp(phone, `Oi ${debtorFirstName}! Recebi sua mensagem. Em que posso te ajudar?`);
        return new Response(JSON.stringify({ ok: true, action: "no_active_case" }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Register inbound interaction
      await supabase.from("case_interactions").insert({
        tenant_id: debtor.tenant_id, case_id: cases[0].id,
        channel: "whatsapp", emitter_type: "debtor", emitter_name: debtor.name,
        content: extractedMessage, content_type: msgType === "text" || msgType === "emoji" ? "text" : msgType,
        delivery_status: "received", interaction_classification: "inbound_message",
      });
      inboundInteractionLogged = true;

      case_id = cases[0].id;
      message = extractedMessage;
      channel = "whatsapp";
      tenant_id = debtor.tenant_id;
    } else {
      // ── Standard internal API call ──
      const { case_id: cid, message: msg, channel: ch, tenant_id: tid } = rawBody;
      if (!cid || !msg || !tid) {
        return new Response(JSON.stringify({ error: "Missing case_id, message, or tenant_id" }), {
          status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      case_id = cid; message = msg; channel = ch || "whatsapp"; tenant_id = tid;
    }

    // ──────────────────────────────────────────────────
    // CORE PROCESSING
    // ──────────────────────────────────────────────────
    const supabase = sb();

    // Load agent config
    const { data: config } = await supabase
      .from("ai_agent_config").select("*").eq("tenant_id", tenant_id).single();

    if (!config || config.status !== "active") {
      if (webhookPhone) await sendWhatsApp(webhookPhone, `Oi ${debtorFirstName}! Recebi sua mensagem. Em que posso te ajudar?`);
      return new Response(JSON.stringify({ ok: true, note: "agent_inactive" }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Load case + debtor
    const { data: caseData } = await supabase
      .from("collection_cases")
      .select("*, debtors!inner(id, name, document_number, document_type, email, phone_primary, address_street, address_city, address_state, address_zip), stores:store_id(name, fantasy_name)")
      .eq("id", case_id).single();

    if (!caseData) {
      if (webhookPhone) await sendWhatsApp(webhookPhone, FALLBACK_MSG_TEMPLATE(debtorFirstName));
      return new Response(JSON.stringify({ ok: true, note: "case_not_found" }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!inboundInteractionLogged) {
      await supabase.from("case_interactions").insert({
        tenant_id, case_id, channel: channel || "whatsapp",
        emitter_type: "debtor", emitter_name: caseData.debtors?.name || debtorFirstName,
        content: message, content_type: "text", delivery_status: "received",
        interaction_classification: "inbound_message",
      });
      inboundInteractionLogged = true;
    }

    // ── CONVERSATION SESSION LOCK — prevent duplicate responses ──
    const convResult = await getOrCreateConversationSession(supabase, caseData.debtor_id, case_id, tenant_id);
    // convSessionId declared at function scope
    if (convResult) {
      convSessionId = convResult.session.id;
      const lockAcquired = await acquireLock(supabase, convResult.session.id);
      if (!lockAcquired) {
        console.log(`Conversation session ${convSessionId} is locked — aborting duplicate`);
        return new Response(JSON.stringify({ ok: true, ignored: "session_locked" }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      console.log(`Lock acquired on conversation session ${convSessionId}`);
    }
    if (caseData.total_debt && caseData.total_debt > (config.max_debt_value_for_ai || 50000)) {
      if (webhookPhone) await sendWhatsApp(webhookPhone, `Oi ${debtorFirstName}! Identifiquei seu caso e vou encaminhar para um atendente especializado.`);
      if (convSessionId) await releaseLock(supabase, convSessionId);
      return new Response(JSON.stringify({ handoff: true, trigger: "high_value" }), {
        status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Load debts
    const { data: debts } = await supabase
      .from("debts")
      .select("creditor_name, original_amount, total_amount, days_overdue")
      .eq("debtor_id", caseData.debtor_id).eq("tenant_id", tenant_id).limit(5);

    const debtDetails = (debts || []).map(d =>
      `Credor: ${d.creditor_name || "N/A"}, Original: R$${d.original_amount}, Atual: R$${d.total_amount}, Atraso: ${d.days_overdue} dias`
    ).join(" | ");

    debtorFirstName = (caseData.debtors?.name || "").split(" ")[0] || "Cliente";
    const storeName: string | undefined = (caseData.stores as any)?.fantasy_name || (caseData.stores as any)?.name || undefined;
    const caseCtx = `Devedor: ${caseData.debtors?.name || "N/A"} (${debtorFirstName}), Valor: R$${caseData.total_debt || 0}, Estágio: ${caseData.stage}, Score: ${caseData.recovery_score || 50}. Dívidas: ${debtDetails || "sem detalhes"}. CPF: ${caseData.debtors?.document_number || "N/A"}${storeName ? `. Loja de origem: ${storeName}` : ""}`;

    // ── 3. SESSION — find active or create new ──
    const { data: activeSessions, error: activeSessionsError } = await supabase
      .from("ai_sessions").select("*")
      .eq("case_id", case_id).eq("status", "active")
      .order("created_at", { ascending: false }).limit(10);

    if (activeSessionsError) console.error("Session lookup failed:", activeSessionsError);

    let session = activeSessions?.[0] || null;

    if ((activeSessions?.length || 0) > 1) {
      const staleIds = activeSessions!.slice(1).map((item: any) => item.id);
      console.log(`Closing duplicate active ai_sessions: ${staleIds.join(", ")}`);
      await supabase.from("ai_sessions").update({
        status: "completed",
        ended_at: new Date().toISOString(),
      }).in("id", staleIds);
    }

    // Check if should restart (>24h stale + greeting/emoji)
    if (session && shouldRestartSession(message, msgType, session)) {
      console.log("Restarting stale session (>24h) — full reset");
      await supabase.from("ai_sessions").update({
        status: "completed", ended_at: new Date().toISOString(),
      }).eq("id", session.id);
      session = null;

      // Close old conversation session + clear pending queue + create fresh one
      if (convSessionId) {
        await closeConversationSession(supabase, convSessionId, caseData.debtor_id, tenant_id);
        convSessionId = null;
      }
      // Force new conversation session with reset state
      const freshResult = await getOrCreateConversationSession(supabase, caseData.debtor_id, case_id, tenant_id);
      if (freshResult) {
        convSessionId = freshResult.session.id;
        const lockOk = await acquireLock(supabase, freshResult.session.id);
        if (!lockOk) {
          console.log("Lock denied on fresh session after restart");
          return new Response(JSON.stringify({ ok: true, note: "lock_denied_restart" }), {
            status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }
    }

    // Check session time limit
    if (session) {
      const elapsed = (Date.now() - new Date(session.started_at).getTime()) / 60000;
      if (elapsed > (config.max_session_minutes || 60)) {
        await supabase.from("ai_sessions").update({
          status: "completed", ended_at: new Date().toISOString(),
        }).eq("id", session.id);
        session = null;
      }
    }

    // Create new session if needed
    if (!session) {
      console.log("Creating new session");
      const { data: newSess, error: sessErr } = await supabase
        .from("ai_sessions")
        .insert({
          tenant_id, case_id, channel: channel || "whatsapp",
          status: "active", started_at: new Date().toISOString(),
          total_turns: 0, turns_without_progress: 0, negotiation_phase: 1,
          current_phase: 1, identidade_confirmada: false, cpf_confirmado: false,
        })
        .select().single();

      if (sessErr) {
        // Unique constraint violation — another request created it concurrently
        if (sessErr.code === "23505") {
          console.log("ai_session unique constraint hit — fetching existing");
          const { data: retry } = await supabase
            .from("ai_sessions").select("*")
            .eq("case_id", case_id).eq("status", "active")
            .maybeSingle();
          if (retry) {
            session = retry;
          } else {
            console.error("ai_session retry fetch failed after 23505");
            if (webhookPhone) await sendWhatsApp(webhookPhone, FALLBACK_MSG_TEMPLATE(debtorFirstName));
            if (convSessionId) await releaseLock(supabase, convSessionId);
            return new Response(JSON.stringify({ ok: true, note: "session_failed" }), {
              status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }
        } else {
          console.error("Session create failed:", sessErr);
          if (webhookPhone) await sendWhatsApp(webhookPhone, FALLBACK_MSG_TEMPLATE(debtorFirstName));
          if (convSessionId) await releaseLock(supabase, convSessionId);
          return new Response(JSON.stringify({ ok: true, note: "session_failed" }), {
            status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      } else {
        session = newSess;
      }
    }

    // Load conversation history
    const { data: recentActions } = await supabase
      .from("ai_agent_actions")
      .select("inbound_message, outbound_message, turn_number, created_at")
      .eq("session_id", session.id)
      .order("created_at", { ascending: true });

    const history = (recentActions || [])
      .map(a => `[Turno ${a.turn_number}] Devedor: ${a.inbound_message || ""} | Julia: ${a.outbound_message || ""}`)
      .join("\n");

    const historyMessages = flattenHistoryMessages(recentActions || []);
    const lastMessages = formatLastMessages(historyMessages, 10);

    const turn = Math.max(session.total_turns || 0, (recentActions || []).length) + 1;
    const hasPriorMsg = historyMessages.some((entry) => entry.role === "assistant");

    // ── Handle special message types BEFORE classification ──

    // EMOJI: classify sentiment and adjust message for AI
    let emojiSentiment: string | undefined;
    if (msgType === "emoji") {
      emojiSentiment = classifyEmoji(message);
      console.log(`Emoji sentiment: ${emojiSentiment}`);
    }

    // IMAGE: document upload is no longer part of the flow.
    // If the client sends an image, acknowledge it and continue negotiation normally.
    if (msgType === "image") {
      if (!message.includes("[foto")) {
        message = "[foto recebida - ignorar e continuar negociacao normalmente]";
      }
    }

    // DOCUMENT/PDF: document upload is no longer part of the negotiation flow.
    // If the client sends a document voluntarily, acknowledge it and continue normally.
    if (msgType === "document" && webhookDocumentInfo) {
      console.log("Document received but document upload is no longer required in the flow. Continuing negotiation.");
      message = "[documento recebido - agradecer e continuar negociacao normalmente. NAO pedir mais documentos.]";
      msgType = "text";
    }

    // ── Classify message ──
    const classification = await classifyMessage(message, caseCtx, history);
    console.log(`Classification: ${classification.intent} / ${classification.sentiment} / conf=${classification.confidence_score}`);

    // Override emoji classification
    if (msgType === "emoji") {
      if (emojiSentiment === "positive") {
        classification.intent = "acceptance";
        classification.sentiment = "positive";
      } else if (emojiSentiment === "negative") {
        classification.intent = "irritation";
        classification.sentiment = "negative";
      } else if (emojiSentiment === "doubt") {
        classification.intent = "unclear";
        classification.sentiment = "neutral";
      }
    }

    // ── SAFETY NET: positive confirmations NEVER trigger handoff ──
    if (isPositiveConfirmation(message, msgType, emojiSentiment)) {
      classification.handoff_required = false;
      classification.handoff_trigger_id = null;
      // If classified as unclear/no_intent but it's a positive confirmation, treat as acceptance
      if (["unclear", "no_intent", "evasion"].includes(classification.intent)) {
        classification.intent = "acceptance";
        classification.sentiment = "positive";
      }
      console.log("Positive confirmation detected — handoff blocked, intent overridden to acceptance");
    }

    // ── Mid-conversation greeting check moved below after persistedPhase is set ──

    // ── Identity confirmation detection ──
    // STEP 1: Read persisted state from conversation_sessions
    let identityConfirmed = false;
    let cpfConfirmed = false;
    let persistedPhase = 1;
    let presentationDone = false;
    let cpfShown = false;
    let addressConfirmed = false;
    let phase5Substep: Phase5Substep | null = null;

    if (convResult?.session) {
      identityConfirmed = convResult.session.identity_confirmed === true;
      persistedPhase = convResult.session.current_phase || 1;
      presentationDone = convResult.session.presentation_done === true;
      addressConfirmed = convResult.session.address_confirmed === true;
      phase5Substep = normalizePhase5Substep(convResult.session.phase5_substep);
      cpfShown = (convResult.session.current_phase || 1) >= 2;
    }

    persistedPhase = Math.max(persistedPhase, session.current_phase || session.negotiation_phase || 1);
    identityConfirmed = identityConfirmed || session.identidade_confirmada === true || persistedPhase >= 3;
    cpfConfirmed = session.cpf_confirmado === true || session.identidade_confirmada === true || identityConfirmed;
    presentationDone = presentationDone || persistedPhase >= 4;
    cpfShown = cpfShown || cpfConfirmed || historyMessages.some((entry) => entry.role === "assistant" && didAskCpfConfirmation(entry.content));

    const lastAssistantMessage = [...historyMessages].reverse().find((entry) => entry.role === "assistant")?.content || "";
    const positiveConfirmation = isPositiveConfirmation(message, msgType, emojiSentiment);

    if (persistedPhase >= 5 && !phase5Substep) {
      phase5Substep = inferPhase5Substep(persistedPhase, addressConfirmed, historyMessages);
      console.log(`>>> Bootstrapping phase5_substep to ${phase5Substep}`);
    }

    // Use compound-aware detection: "Bom dia sim é ele" should still count
    const nameConfirmed = positiveConfirmation || containsIdentityConfirmation(message);
    if (nameConfirmed && didAskNameConfirmation(lastAssistantMessage) && persistedPhase < 2) {
      persistedPhase = 2;
      // CRITICAL: only advance to 2, NEVER skip to 3 even if message also contains other info
      console.log(">>> Name confirmation detected. Advancing session to phase 2 ONLY (strict one-phase-at-a-time)");
    }

    if (positiveConfirmation && didAskCpfConfirmation(lastAssistantMessage) && persistedPhase < 3) {
      identityConfirmed = true;
      cpfConfirmed = true;
      persistedPhase = 3;
      console.log(">>> Identity confirmed! Updating phase to 3 in DB BEFORE AI call");
      cpfShown = true;
    }

    if (!presentationDone && historyMessages.some((entry) => entry.role === "assistant" && didPresentDebt(entry.content))) {
      presentationDone = true;
      persistedPhase = Math.max(persistedPhase, 4);
    }

    // ── Deterministic Phase 5 state machine BEFORE AI ──
    // BUG-IA-02 FIX: update phase5_substep in DB BEFORE calling the model
    // so the system prompt reflects the correct substep
    if (persistedPhase >= 5) {
      phase5Substep = phase5Substep || PHASE5_SUBSTEPS.ADDRESS;

      // Migrate legacy document substeps to DONE
      if (phase5Substep === PHASE5_SUBSTEPS.DOCUMENT || phase5Substep === PHASE5_SUBSTEPS.DOCUMENT_CONFIRMATION) {
        phase5Substep = PHASE5_SUBSTEPS.DONE;
        console.log(">>> Phase 5: legacy document substep migrated to DONE");
      }

      if (phase5Substep === PHASE5_SUBSTEPS.ADDRESS && positiveConfirmation) {
        addressConfirmed = true;
        phase5Substep = PHASE5_SUBSTEPS.VALUES;
        console.log(">>> Phase 5: address confirmed in code. Advancing to aguardando_confirmacao_valores");
        // Persist immediately so the system prompt uses the updated substep
        if (convSessionId) {
          await supabase.from("conversation_sessions").update({
            address_confirmed: true,
            phase5_substep: PHASE5_SUBSTEPS.VALUES,
          }).eq("id", convSessionId);
        }
      } else if (phase5Substep === PHASE5_SUBSTEPS.VALUES && positiveConfirmation) {
        // Skip document step — go directly to DONE
        phase5Substep = PHASE5_SUBSTEPS.DONE;
        console.log(">>> Phase 5: values confirmed in code. Advancing directly to concluido (document step removed)");
        // Persist immediately
        if (convSessionId) {
          await supabase.from("conversation_sessions").update({
            phase5_substep: PHASE5_SUBSTEPS.DONE,
          }).eq("id", convSessionId);
        }
      }
    }

    // ── Mid-conversation greeting: don't reset context ──
    const MID_CONV_GREETINGS = new Set(["oi", "opa", "estou aqui", "to aqui", "voltei", "oi!", "opa!", "oie", "oi?", "hey", "eae", "eai"]);
    const normalizedMsg = message.trim().toLowerCase().replace(/[!?.]+$/g, "");
    let isMidConvGreeting = false;
    if (MID_CONV_GREETINGS.has(normalizedMsg) && hasPriorMsg && persistedPhase >= 2) {
      classification.intent = "unclear";
      classification.sentiment = "neutral";
      classification.handoff_required = false;
      isMidConvGreeting = true;
      console.log("Mid-conversation greeting detected — maintaining context, no handoff");
    }

    if (convSessionId) {
      await supabase.from("conversation_sessions").update({
        current_phase: persistedPhase,
        identity_confirmed: identityConfirmed,
        presentation_done: presentationDone,
        address_confirmed: addressConfirmed,
        phase5_substep: phase5Substep,
      }).eq("id", convSessionId);
    }

    await supabase.from("ai_sessions").update({
      current_phase: persistedPhase,
      negotiation_phase: persistedPhase,
      identidade_confirmada: identityConfirmed,
      cpf_confirmado: cpfConfirmed,
    }).eq("id", session.id);

    console.log(`Identity confirmed: ${identityConfirmed}, CPF confirmed: ${cpfConfirmed}, Persisted phase: ${persistedPhase}, Presentation done: ${presentationDone}`);

    // ── Determine phase using persisted state ──
    const phase = getNegotiationPhase(turn, hasPriorMsg, classification, identityConfirmed, persistedPhase, presentationDone);

    if (phase.phase === 5 && !phase5Substep) {
      phase5Substep = addressConfirmed ? PHASE5_SUBSTEPS.VALUES : PHASE5_SUBSTEPS.ADDRESS;
      if (convSessionId) {
        await supabase.from("conversation_sessions").update({
          current_phase: 5,
          address_confirmed: addressConfirmed,
          phase5_substep: phase5Substep,
        }).eq("id", convSessionId);
      }
    }

    // ── SAFETY NET: if last Julia message was a proposal and client confirms → NEVER handoff ──
    const lastJuliaMsg = [...historyMessages].reverse().find(e => e.role === "assistant")?.content || "";
    const wasProposal = didOfferProposal(lastJuliaMsg);
    if (wasProposal && positiveConfirmation) {
      classification.handoff_required = false;
      classification.handoff_trigger_id = null;
      classification.intent = "acceptance";
      classification.sentiment = "positive";
      console.log("SAFETY: Client confirmed after proposal — forcing acceptance, blocking any handoff");
    }

    // ── Check hard limits ──
    const limits = checkHardLimits(classification, config, turn);
    let needsHandoff = limits.handoff;
    let trigger = limits.trigger;

    // Override: AI-resolvable intents never trigger handoff
    if (!limits.handoff && classification.handoff_required && !AI_RESOLVES.has(classification.intent)) {
      needsHandoff = true;
      trigger = classification.handoff_trigger_id || classification.intent;
    }

    // FINAL SAFETY: positive confirmations NEVER escalate, period
    if (positiveConfirmation && needsHandoff) {
      console.log(`SAFETY OVERRIDE: blocking handoff for positive confirmation "${message}" (was trigger: ${trigger})`);
      needsHandoff = false;
      trigger = null;
    }

    const canTreatAsPromise = presentationDone || persistedPhase >= 4 || phase.phase >= 4;
    const isPromise = canTreatAsPromise && ["payment_intent_high", "acceptance", "promise_to_pay"].includes(classification.intent);

    // ── Create action record ──
    const { data: action } = await supabase.from("ai_agent_actions").insert({
      tenant_id, session_id: session.id, case_id,
      function_executed: needsHandoff ? "escalate_to_human" : isPromise ? "confirm_promise" : classification.suggested_response_path,
      turn_number: turn, inbound_message: message, channel: channel || "whatsapp",
      confidence_score: classification.confidence_score,
      handoff_required: needsHandoff, handoff_trigger_id: trigger,
      limits_checked: { max_turns: config.max_turns_per_session || 10, phase: phase.phase },
      policy_applied: { max_discount_upfront: config.max_discount_upfront || 20, max_installments: config.max_installments || 12 },
    }).select().single();

    // Save classification
    if (action) {
      await supabase.from("ai_message_classifications").insert({
        tenant_id, action_id: action.id, session_id: session.id, case_id,
        raw_message: message, intent: classification.intent, sentiment: classification.sentiment,
        debtor_profile_update: classification.debtor_profile_update,
        confidence_score: classification.confidence_score,
        handoff_required: needsHandoff, handoff_trigger_id: trigger,
        suggested_response_path: classification.suggested_response_path,
        key_phrases_detected: classification.key_phrases_detected || [],
        classification_model: "google/gemini-3-flash-preview",
      });
    }

    // ── HANDOFF ──
    if (needsHandoff) {
      let escalationMsg: string;
      if (trigger === "PEDIDO_HUMANO") {
        escalationMsg = `Claro, ${debtorFirstName}! Vou te passar pra um dos nossos atendentes agora. Em breve alguém entra em contato.`;
      } else if (trigger === "RISCO_JURIDICO") {
        escalationMsg = `Compreendo, ${debtorFirstName}. Você tem todo o direito. Vou encaminhar seu caso para nossa equipe. Nossa proposta continua aberta.`;
      } else if (trigger === "ABUSO_VERBAL") {
        escalationMsg = `${debtorFirstName}, preciso que a conversa seja respeitosa pra poder te ajudar. Vou encaminhar pra outro atendente.`;
      } else {
        escalationMsg = `${debtorFirstName}, vou encaminhar pra um atendente que pode te ajudar melhor com isso. Em breve entram em contato.`;
      }

      if (webhookPhone) await sendWhatsApp(webhookPhone, escalationMsg);

      await supabase.from("case_interactions").insert({
        tenant_id, case_id, channel: channel || "whatsapp",
        emitter_type: "ai", emitter_name: "Julia", content: escalationMsg,
        content_type: "text", delivery_status: "sent", interaction_classification: "escalation",
        markers: ["escalated", trigger || "unknown"],
      });

      if (action) await supabase.from("ai_agent_actions").update({ outbound_message: escalationMsg }).eq("id", action.id);

      // Create escalation notification for operator
      const last5 = (recentActions || []).slice(-5)
        .map(a => `Dev: ${a.inbound_message || ""}\nJulia: ${a.outbound_message || ""}`)
        .join("\n---\n");

      await createEscalationNotification(
        supabase, tenant_id, case_id, caseData.debtors?.name || "Desconhecido",
        caseData.total_debt || 0, trigger || "unknown", caseData.assigned_to,
        last5,
      );

      // Handoff summary
      const bestOffer = `À vista: ${config.max_discount_upfront || 20}% desc, Parcelado: até ${config.max_installments || 12}x`;
      const summary = await generateHandoffSummary(
        caseCtx, history + `\n[Turno ${turn}] Dev: ${message}`,
        trigger || "unknown", phase.phase, bestOffer, classification.receptivity_level || 3,
      );

      const { data: handoff } = await supabase.from("ai_handoff_summaries").insert({
        tenant_id, session_id: session.id, case_id,
        case_snapshot: { debtor: caseData.debtors, total_debt: caseData.total_debt, stage: caseData.stage },
        conversation_summary: summary.conversation_summary,
        best_next_action: summary.best_next_action,
        risk_alerts: summary.risk_alerts,
        handoff_trigger: trigger, handoff_trigger_excerpt: message.substring(0, 500),
        ai_confidence_at_handoff: classification.confidence_score,
        assigned_to: caseData.assigned_to, human_status: "waiting",
      }).select().single();

      await supabase.from("ai_sessions").update({
        status: "handed_off", ended_at: new Date().toISOString(),
        handoff_triggered: true, handoff_trigger_id: trigger,
        handoff_summary_id: handoff?.id,
        total_turns: turn,
      }).eq("id", session.id);

      // Close conversation session on handoff
      if (convSessionId) await closeConversationSession(supabase, convSessionId, caseData.debtor_id, tenant_id);

      return new Response(JSON.stringify({
        handoff: true, trigger, message: escalationMsg, phase: phase.phase,
      }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // ══════════════════════════════════════════════════════════════
    // JULIA INTELLIGENCE LAYER — structured understanding + consultation
    // ══════════════════════════════════════════════════════════════
    const understanding = buildUnderstanding(message, classification, {
      lastQuestion: [...historyMessages].reverse().find(e => e.role === "assistant" && e.content.includes("?"))?.content,
      currentPhase: phase.phase,
      identityConfirmed,
      presentationDone,
      lastPaymentOffer: undefined,
    });

    const shortMemory = buildShortTermMemory(historyMessages, classification);

    const consultDecision = shouldConsultAiAgent(understanding, shortMemory, {
      currentPhase: phase.phase,
      turn,
      alreadyConsultedAi: false,
    });

    let aiConsultResult: AiConsultResult | null = null;
    let juliaFallbackUsed = false;

    if (consultDecision.shouldConsult) {
      console.log(`[Julia Intelligence] Consulting AI: reasons=${consultDecision.reasons.join(',')}, priority=${consultDecision.priority}`);

      aiConsultResult = await consultAiAgentBeforeReply(
        understanding, shortMemory, consultDecision,
        { caseContext: caseCtx, history, currentPhase: phase.phase, firstName: debtorFirstName, rawMessage: message },
        LOVABLE_API_KEY,
      );

      if (aiConsultResult.success) {
        console.log(`[Julia Intelligence] AI recommends: ${aiConsultResult.recommendedAction} — ${aiConsultResult.suggestedApproach}`);

        // Apply adjusted classification if AI disagrees
        if (aiConsultResult.adjustedIntent) {
          console.log(`[Julia Intelligence] Intent adjusted: ${classification.intent} → ${aiConsultResult.adjustedIntent}`);
          classification.intent = aiConsultResult.adjustedIntent;
        }
        if (aiConsultResult.adjustedConfidence !== undefined) {
          classification.confidence_score = aiConsultResult.adjustedConfidence;
        }

        // Check if consultation result requires fallback
        if (shouldUseFallback(aiConsultResult.success, aiConsultResult.adjustedConfidence)) {
          const fallback = getSafeFallback(shortMemory, {
            currentPhase: phase.phase,
            firstName: debtorFirstName,
            ambiguityFlags: understanding.ambiguityFlags,
          });
          console.log(`[Julia Intelligence] Using safe fallback: ${fallback.action}`);
          juliaFallbackUsed = true;
        }
      } else {
        // Consultation failed — use fallback
        console.log("[Julia Intelligence] Consultation failed, using safe fallback");
        const fallback = getSafeFallback(shortMemory, {
          currentPhase: phase.phase,
          firstName: debtorFirstName,
          ambiguityFlags: understanding.ambiguityFlags,
        });

        if (fallback.action === "handoff") {
          // Force handoff
          needsHandoff = true;
          trigger = "PEDIDO_HUMANO";
        }
        juliaFallbackUsed = true;
      }
    }

    // ── Generate response ──
    // If mid-conversation greeting, inject resume context into the message
    let effectiveMessage = message;
    if (isMidConvGreeting) {
      // Find the last pending topic from history
      const lastJuliaMsgForResume = [...historyMessages].reverse().find(e => e.role === "assistant")?.content || "";
      effectiveMessage = `[CONTEXTO: o cliente mandou apenas "${message}" como saudação no meio de uma conversa ativa. A última mensagem da Julia foi: "${lastJuliaMsgForResume.substring(0, 200)}". RETOME de onde parou com UMA frase curta que reconheça o "oi" e relembre o último ponto pendente. NÃO reinicie a conversa. NÃO repita a saudação. NÃO faça duas perguntas.]`;
    }

    // Inject AI consultation guidance into effective message
    if (aiConsultResult?.success && aiConsultResult.suggestedApproach && !juliaFallbackUsed) {
      effectiveMessage = `[ORIENTAÇÃO DO SUPERVISOR: ${aiConsultResult.suggestedApproach}. Ação recomendada: ${aiConsultResult.recommendedAction}]\n\nMensagem do cliente: ${effectiveMessage}`;
    }

    // Build debtor address string for Phase 5
    const debtorAddr = caseData.debtors;
    let debtorAddress: string | undefined;
    if (debtorAddr?.address_street) {
      const parts = [debtorAddr.address_street, debtorAddr.address_city, debtorAddr.address_state].filter(Boolean);
      debtorAddress = parts.join(", ");
      if (debtorAddr.address_zip) debtorAddress += ` — CEP ${debtorAddr.address_zip}`;
    }

    // Load debtor memory for personalized responses
    let debtorMemory: any = null;
    try {
      const { data: memData } = await supabase
        .from("ai_debtor_memory")
        .select("behavioral_profile, negotiation_style, preferred_contact_time, promises_kept_count, promises_broken_count, best_offer_accepted_percent, last_session_summary")
        .eq("debtor_id", caseData.debtor_id)
        .eq("company_id", tenant_id)
        .maybeSingle();
      if (memData) {
        debtorMemory = memData;
        console.log(`[Julia Intelligence] Debtor memory loaded: profile=${memData.behavioral_profile}, style=${memData.negotiation_style}`);
      }
    } catch (memErr) { console.error("Debtor memory load error (non-blocking):", memErr); }

    const sessState = { identityConfirmed, persistedPhase, presentationDone, cpfConfirmed, cpfShown, lastMessages, debtorAddress, addressConfirmed, phase5Substep };

    let finalResponse: string;

    if (juliaFallbackUsed && !needsHandoff) {
      // Use safe fallback response directly
      const fallback = getSafeFallback(shortMemory, {
        currentPhase: phase.phase,
        firstName: debtorFirstName,
        ambiguityFlags: understanding.ambiguityFlags,
      });
      finalResponse = fallback.response;
      console.log(`[Julia Intelligence] Fallback response used: "${finalResponse.substring(0, 80)}"`);
    } else {
      const aiResponse = await generateResponse(
        config, caseCtx, history, classification, phase, turn,
        debtorFirstName, hasPriorMsg, msgType, emojiSentiment, effectiveMessage,
        caseData.debtors?.name, caseData.debtors?.document_number,
        sessState, historyMessages, debtorMemory, storeName,
      );
      finalResponse = validateResponse(aiResponse) ? aiResponse : FALLBACK_MSG_TEMPLATE(debtorFirstName);
    }

    // Check for repetition using memory
    if (wouldRepeatQuestion(finalResponse, shortMemory, historyMessages)) {
      console.log("[Julia Intelligence] Repetition detected — regenerating");
      const regenResponse = await generateResponse(
        config, caseCtx, history, classification, phase, turn,
        debtorFirstName, hasPriorMsg, msgType, emojiSentiment,
        `[IMPORTANTE: Sua última resposta repetiria uma pergunta já feita. A última pergunta foi: "${shortMemory.ultimaPergunta}". Faça uma pergunta DIFERENTE ou avance a conversa. Mensagem do cliente: ${message}]`,
        caseData.debtors?.name, caseData.debtors?.document_number,
        sessState, historyMessages, debtorMemory, storeName,
      );
      if (regenResponse && validateResponse(regenResponse)) {
        finalResponse = regenResponse;
      }
    }

    if (phase.phase === 5 && phase5Substep) {
      const phase5Fallback = buildPhase5FallbackResponse(phase5Substep, debtorFirstName, historyMessages);
      if (phase5Fallback && !isValidPhase5Response(finalResponse, phase5Substep)) {
        console.log(`PHASE 5 OVERRIDE: invalid response for substep ${phase5Substep}. Using deterministic fallback.`);
        finalResponse = phase5Fallback;
      }
    }

    // ════════════════════════════════════════════════════════════
    // VALIDATION PIPELINE — detect errors BEFORE sending
    // ════════════════════════════════════════════════════════════
    const detectedErrors: Array<{ tipo: string; original: string; corrigida?: string; autocorrigido: boolean; requer_humano: boolean }> = [];

    // Count same-type errors in this session for requer_humano threshold
    const { data: sessionErrors } = await supabase.from("conversation_errors")
      .select("tipo_erro").eq("session_id", session.id);
    const errorCountByType = (sessionErrors || []).reduce((acc: Record<string, number>, e: any) => {
      acc[e.tipo_erro] = (acc[e.tipo_erro] || 0) + 1; return acc;
    }, {} as Record<string, number>);

    async function regenWithConstraint(constraint: string): Promise<string | null> {
      try {
        const retry = await generateResponse(
          config, caseCtx, history, classification, phase, turn,
          debtorFirstName, hasPriorMsg, msgType, emojiSentiment,
          `[${constraint}. Mensagem original do cliente: ${message}]`,
          caseData.debtors?.name, caseData.debtors?.document_number,
          sessState, historyMessages, debtorMemory, storeName,
        );
        if (retry && validateResponse(retry)) return retry;
      } catch (e) { console.error("Regen error:", e); }
      return null;
    }

    // VALIDATION 1 — Double questions
    const questionCount = (finalResponse.match(/\?/g) || []).length;
    if (questionCount > 1) {
      const original = finalResponse;
      const fixed = await regenWithConstraint(
        "Sua resposta anterior continha mais de uma pergunta. Isso é proibido. Reescreva mantendo apenas a pergunta mais importante. Máximo 2 frases"
      );
      if (fixed && (fixed.match(/\?/g) || []).length <= 1) {
        finalResponse = fixed;
        detectedErrors.push({ tipo: "ERRO_DUPLA_PERGUNTA", original, corrigida: fixed, autocorrigido: true, requer_humano: (errorCountByType["ERRO_DUPLA_PERGUNTA"] || 0) >= 2 || phase.phase === 5 });
      } else {
        // Truncate to first question
        const first = finalResponse.match(/^[^?]*\?/);
        if (first) finalResponse = first[0].trim();
        detectedErrors.push({ tipo: "ERRO_DUPLA_PERGUNTA", original, corrigida: finalResponse, autocorrigido: true, requer_humano: phase.phase === 5 });
      }
      console.log("VALIDATION: ERRO_DUPLA_PERGUNTA detected and corrected");
    }

    // VALIDATION 2 — Forbidden words
    const FORBIDDEN_WORDS = /inadimplente|devedor|pendência financeira|regularizar sua situação|débito em aberto|inadimplência|negativação/i;
    if (FORBIDDEN_WORDS.test(finalResponse)) {
      const original = finalResponse;
      const fixed = await regenWithConstraint(
        "Sua resposta usou palavras proibidas. Reescreva sem usar: inadimplente, devedor, pendência financeira, regularizar, débito em aberto, inadimplência, negativação. Use: conta, valor, assunto, compromisso"
      );
      if (fixed && !FORBIDDEN_WORDS.test(fixed)) {
        finalResponse = fixed;
        detectedErrors.push({ tipo: "ERRO_PALAVRA_PROIBIDA", original, corrigida: fixed, autocorrigido: true, requer_humano: (errorCountByType["ERRO_PALAVRA_PROIBIDA"] || 0) >= 2 });
      } else {
        // Manual replacement
        finalResponse = finalResponse
          .replace(/inadimplente/gi, "cliente")
          .replace(/devedor/gi, "cliente")
          .replace(/pendência financeira/gi, "conta em aberto")
          .replace(/regularizar sua situação/gi, "resolver essa questão")
          .replace(/débito em aberto/gi, "conta pendente")
          .replace(/inadimplência/gi, "atraso")
          .replace(/negativação/gi, "registro");
        detectedErrors.push({ tipo: "ERRO_PALAVRA_PROIBIDA", original, corrigida: finalResponse, autocorrigido: true, requer_humano: false });
      }
      console.log("VALIDATION: ERRO_PALAVRA_PROIBIDA detected and corrected");
    }

    // VALIDATION 3 — Wrongful escalation
    const ESCALATION_PHRASES = /vou encaminhar para um atendente|vou transferir|um colega vai te atender|vou te passar para|encaminhar pra um atendente/i;
    if (ESCALATION_PHRASES.test(finalResponse) && !needsHandoff) {
      const original = finalResponse;
      const fixed = await regenWithConstraint(
        `Você tentou escalar para humano sem motivo válido. O cliente acabou de responder positivamente. Continue a negociação normalmente a partir da Fase ${phase.phase}. Não mencione transferência para atendente`
      );
      if (fixed && !ESCALATION_PHRASES.test(fixed)) {
        finalResponse = fixed;
      }
      const isAcceptanceContext = positiveConfirmation || ["acceptance", "payment_intent_high", "promise_to_pay"].includes(classification.intent);
      detectedErrors.push({
        tipo: "ERRO_ESCALADA_INDEVIDA", original, corrigida: finalResponse,
        autocorrigido: true,
        requer_humano: isAcceptanceContext || phase.phase === 5,
      });
      console.log("VALIDATION: ERRO_ESCALADA_INDEVIDA detected and corrected");
    }

    // VALIDATION 4 — Phase repetition
    const PHASE1_PHRASES = /nesse contato falo com|aqui é a julia|falo com o sr\.|falo com a sra\./i;
    if (PHASE1_PHRASES.test(finalResponse) && persistedPhase >= 2 && hasPriorMsg) {
      const original = finalResponse;
      const fixed = await regenWithConstraint(
        `Você voltou para a Fase 1 mas ela já foi concluída. A fase atual é ${phase.phase}. Identidade confirmada: ${identityConfirmed}. Continue de onde a conversa parou sem repetir apresentação ou pedido de CPF`
      );
      if (fixed && !PHASE1_PHRASES.test(fixed)) {
        finalResponse = fixed;
      }
      detectedErrors.push({ tipo: "ERRO_REPETICAO_FASE", original, corrigida: finalResponse, autocorrigido: true, requer_humano: (errorCountByType["ERRO_REPETICAO_FASE"] || 0) >= 2 });
      console.log("VALIDATION: ERRO_REPETICAO_FASE detected and corrected");
    }

    // VALIDATION 5 — Message too long
    const sentenceCount = finalResponse.split(/[.!]\s/).length;
    if (sentenceCount > 3 || finalResponse.length > 300) {
      const original = finalResponse;
      const fixed = await regenWithConstraint(
        "Sua resposta é longa demais. Reescreva em no máximo 2 frases e 1 pergunta. Seja direto"
      );
      if (fixed && fixed.length <= 300) {
        finalResponse = fixed;
        detectedErrors.push({ tipo: "ERRO_MENSAGEM_LONGA", original, corrigida: fixed, autocorrigido: true, requer_humano: false });
      } else {
        detectedErrors.push({ tipo: "ERRO_MENSAGEM_LONGA", original, corrigida: finalResponse, autocorrigido: false, requer_humano: false });
      }
      console.log("VALIDATION: ERRO_MENSAGEM_LONGA detected");
    }

    // VALIDATION 6 — Phase-skip prevention: debt mentioned before CPF confirmed
    if (phase.phase <= 2 && !cpfConfirmed && didPresentDebt(finalResponse)) {
      const original = finalResponse;
      const cpfMask = maskCpf(caseData.debtors?.document_number);
      const fixed = await regenWithConstraint(
        `ERRO CRÍTICO: Você apresentou a dívida mas o CPF ainda não foi confirmado. A fase atual é ${phase.phase}. Você DEVE perguntar APENAS o CPF mascarado ${cpfMask}. Não mencione valor, loja ou vencimento.`
      );
      if (fixed && !didPresentDebt(fixed)) {
        finalResponse = fixed;
      } else {
        // Hard deterministic fallback
        finalResponse = `Pode confirmar por favor se esse é o seu CPF: ${cpfMask}?`;
      }
      detectedErrors.push({ tipo: "ERRO_PULO_FASE", original, corrigida: finalResponse, autocorrigido: true, requer_humano: false });
      console.log("VALIDATION: Phase-skip BLOCKED — debt before CPF confirmation");
    }

    // VALIDATION 7 — Phase-skip prevention: proposal before debt presentation
    if (phase.phase <= 3 && !presentationDone && didOfferProposal(finalResponse)) {
      const original = finalResponse;
      const fixed = await regenWithConstraint(
        `ERRO CRÍTICO: Você fez uma proposta mas a dívida ainda não foi apresentada. A fase atual é ${phase.phase}. Apresente APENAS a dívida (valor, loja, data) e pergunte se o cliente lembra. Não faça proposta.`
      );
      if (fixed && !didOfferProposal(fixed)) {
        finalResponse = fixed;
      }
      detectedErrors.push({ tipo: "ERRO_PULO_FASE", original, corrigida: finalResponse, autocorrigido: true, requer_humano: false });
      console.log("VALIDATION: Phase-skip BLOCKED — proposal before debt presentation");
    }

    // VALIDATION 8 — Phase-skip prevention: CPF question in phase 1 first message
    if (phase.phase === 1 && !hasPriorMsg && didAskCpfConfirmation(finalResponse)) {
      const original = finalResponse;
      const fixed = await regenWithConstraint(
        `ERRO: Você pediu o CPF na primeira mensagem. Na Fase 1 você deve APENAS cumprimentar e perguntar se fala com a pessoa certa. Use: "${getGreeting()}, tudo bem? Nesse contato falo com o Sr. ${caseData.debtors?.name || debtorFirstName}?"`
      );
      if (fixed && !didAskCpfConfirmation(fixed)) {
        finalResponse = fixed;
      } else {
        finalResponse = `${getGreeting()}, tudo bem? Nesse contato falo com o Sr. ${caseData.debtors?.name || debtorFirstName}?`;
      }
      detectedErrors.push({ tipo: "ERRO_PULO_FASE", original, corrigida: finalResponse, autocorrigido: true, requer_humano: false });
      console.log("VALIDATION: Phase-skip BLOCKED — CPF in phase 1");
    }

    // ── Log all detected errors to conversation_errors table ──
    for (const err of detectedErrors) {
      try {
        await supabase.from("conversation_errors").insert({
          tenant_id, caso_id: case_id, devedor_id: caseData.debtor_id,
          devedor_nome: caseData.debtors?.name || debtorFirstName,
          session_id: session.id, tipo_erro: err.tipo,
          mensagem_original: err.original, mensagem_corrigida: err.corrigida || null,
          fase_atual: phase.phase, autocorrigido: err.autocorrigido,
          requer_humano: err.requer_humano,
        });
      } catch (logErr) { console.error("Error logging conversation_error:", logErr); }
    }
    if (detectedErrors.length > 0) {
      console.log(`VALIDATION PIPELINE: ${detectedErrors.length} error(s) detected and processed`);
    }

    // Register interaction
    const { data: interaction } = await supabase.from("case_interactions").insert({
      tenant_id, case_id, channel: channel || "whatsapp",
      emitter_type: "ai", emitter_name: "Julia", content: finalResponse,
      content_type: "text", delivery_status: "sent",
      interaction_classification: isPromise ? "promise_registered" : "response",
    }).select().single();

    if (action && interaction) {
      await supabase.from("ai_agent_actions").update({
        outbound_message: finalResponse, resulting_interaction_id: interaction.id,
      }).eq("id", action.id);
    }

    // Send via WhatsApp
    if (webhookPhone) await sendWhatsApp(webhookPhone, finalResponse);

    // ── Handle promise with future date ──
    if (isPromise) {
      try {
        const dateMatch = message.match(/dia (\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?)?)/i) ||
          finalResponse.match(/dia (\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)/i);

        if (dateMatch) {
          const promisedDate = dateMatch[1].includes("/")
            ? dateMatch[1].split("/").reverse().join("-")
            : (() => { const d = new Date(); d.setDate(parseInt(dateMatch[1])); if (d < new Date()) d.setMonth(d.getMonth() + 1); return d.toISOString().split("T")[0]; })();

          const { data: promiseRecord } = await supabase.from("case_promises").insert({
            tenant_id, case_id, promised_value: caseData.total_debt || 0,
            promised_date: promisedDate, status: "active", source: "ai_agent",
            notes: `Julia via WhatsApp. Turno ${turn}.`,
          }).select().single();

          if (promiseRecord) {
            try {
              await fetch(`${SUPABASE_URL}/functions/v1/google-calendar`, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: "Bearer " + SUPABASE_SERVICE_ROLE_KEY },
                body: JSON.stringify({
                  action: "create_event", tenant_id, promise_id: promiseRecord.id,
                  debtor_name: caseData.debtors?.name || "Devedor",
                  debt_value: caseData.total_debt || 0,
                  promised_date: promisedDate, case_id,
                }),
              });
            } catch (calErr) { console.error("Calendar err:", calErr); }
          }
        }
      } catch (promErr) { console.error("Promise err:", promErr); }
    }

    // ── Update session ──
    const progressIntents = new Set(["payment_intent_high", "payment_intent_medium", "negotiation_request", "acceptance", "promise_to_pay"]);
    const progress = progressIntents.has(classification.intent);
    const noProgress = progress ? 0 : (session.turns_without_progress || 0) + 1;

    const askedCpfNow = didAskCpfConfirmation(finalResponse);
    const presentedDebtNow = didPresentDebt(finalResponse);
    // BUG-IA-01 FIX: clamp nextPhase to at most persistedPhase + 1
    const idealNextPhase = isPromise
      ? 5
      : presentedDebtNow
        ? 4
        : askedCpfNow
          ? Math.max(persistedPhase, 2)
          : phase.phase;
    const nextPhase = Math.min(idealNextPhase, persistedPhase + 1);

    const nextIdentityConfirmed = identityConfirmed || nextPhase >= 3;
    const nextCpfConfirmed = cpfConfirmed || nextIdentityConfirmed;
    const nextPresentationDone = presentationDone || presentedDebtNow || nextPhase >= 4;
    let nextPhase5Substep = phase5Substep;

    if (nextPhase < 5) {
      nextPhase5Substep = null;
    } else {
      nextPhase5Substep = nextPhase5Substep || (addressConfirmed ? PHASE5_SUBSTEPS.VALUES : PHASE5_SUBSTEPS.ADDRESS);
      // BUG-IA-02 FIX: only ADVANCE substep based on AI response, never regress.
      // The state machine (lines above) already advanced the substep correctly.
      // Here we only allow forward movement to prevent infinite address loop.
      const SUBSTEP_ORDER: Phase5Substep[] = [
        PHASE5_SUBSTEPS.ADDRESS,
        PHASE5_SUBSTEPS.VALUES,
        PHASE5_SUBSTEPS.DONE,
      ];
      const currentSubstepIdx = SUBSTEP_ORDER.indexOf(nextPhase5Substep);
      let detectedSubstep: Phase5Substep | null = null;
      if (didInformContractPreparation(finalResponse)) detectedSubstep = PHASE5_SUBSTEPS.DONE;
      else if (didAskValueConfirmation(finalResponse)) detectedSubstep = PHASE5_SUBSTEPS.VALUES;
      else if (didAskAddressConfirmation(finalResponse)) detectedSubstep = PHASE5_SUBSTEPS.ADDRESS;
      if (detectedSubstep) {
        const detectedIdx = SUBSTEP_ORDER.indexOf(detectedSubstep);
        if (detectedIdx > currentSubstepIdx) {
          nextPhase5Substep = detectedSubstep;
        }
        // If detectedIdx <= currentSubstepIdx, do NOT regress — keep current substep
      }
    }

    await supabase.from("ai_sessions").update({
      total_turns: turn,
      turns_without_progress: noProgress,
      negotiation_phase: nextPhase,
      current_phase: nextPhase,
      identidade_confirmada: nextIdentityConfirmed,
      cpf_confirmado: nextCpfConfirmed,
    }).eq("id", session.id);

    // Release lock + update conversation session with persisted phase state
    const stepMap: Record<number, string> = { 1: "greeting", 2: "cpf_confirmation", 3: "debt_presentation", 4: "negotiation", 5: "closing" };
    // Detect if this response contained debt presentation
    const justPresentedDebt = /conta de R\$|referente a uma compra|vencimento em/i.test(finalResponse);
    const newPresentationDone = presentationDone || justPresentedDebt;

    if (convSessionId) {
      await supabase.from("conversation_sessions").update({
        locked: false,
        locked_at: null,
        last_message_at: new Date().toISOString(),
        turn_count: turn,
        current_step: stepMap[nextPhase] || "negotiation",
        current_phase: nextPhase,
        identity_confirmed: nextIdentityConfirmed,
        presentation_done: nextPresentationDone,
        address_confirmed: addressConfirmed,
        phase5_substep: nextPhase5Substep,
      }).eq("id", convSessionId);
    }

    return new Response(JSON.stringify({
      handoff: false, response: finalResponse,
      classification: { intent: classification.intent, sentiment: classification.sentiment },
      turn, phase: phase.phase, is_promise: isPromise,
    }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  } catch (e) {
    console.error("AI agent critical error:", e);
    // Release lock on error
    if (convSessionId) {
      try { await releaseLock(sb(), convSessionId); } catch (_) {}
    }
    // Try fallback reply
    if (webhookPhone) {
      try { await sendWhatsApp(webhookPhone, FALLBACK_MSG_TEMPLATE(debtorFirstName)); } catch (_) {}
    }
    return new Response(JSON.stringify({ ok: true, note: "internal_error_handled" }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
}));
