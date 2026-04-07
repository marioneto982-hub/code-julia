import { guardedHandler, adminClient, corsHeaders } from "../_shared/guardrails.ts";
import { normalizeMessage } from "../_shared/message-normalizer.ts";
import { buildUnderstanding, type StructuredUnderstanding } from "../_shared/julia-understanding.ts";
import { buildShortTermMemory, wouldRepeatQuestion, detectStuckRecondution, type ShortTermMemory } from "../_shared/julia-memory.ts";
import { shouldConsultAiAgent, type ConsultDecision } from "../_shared/julia-consult-decision.ts";
import { consultAiAgentBeforeReply, type AiConsultResult } from "../_shared/julia-ai-consult.ts";
import { getSafeFallback, shouldUseFallback } from "../_shared/julia-fallback.ts";
import { DEAL_POLICY, getMaxParcelas, validateDeal, buildOffer } from "../_shared/deal-policy.ts";
import { applyHardGuards, JA_PAGUEI_REGEX } from "../_shared/julia-hard-guards.ts";
import { isCpfMaskedDenial, isPhase1IdentityAck, normalizeForMatch } from "../_shared/julia-identity-flow.ts";
import { JULIA_IA_MESSAGES, juliaEnvelope, juliaJson } from "../_shared/julia-ia-response.ts";
import { juliaOpError, juliaOpInfo, juliaOpWarn } from "../_shared/julia-ia-observability.ts";
import { getCallerContext, assertTenantOwnership, assertDispatchRole } from "../_shared/auth.ts";
import { resolveAnthropicKey } from "../_shared/anthropic-key.ts";
import { normalizeAiAgentDispatchPayload } from "../_shared/ai-agent-dispatch.ts";
import { buildJuliaSystemPrompt, computeOfferLadder, isExplicitRejection, isExplicitAcceptance, isReadyToClose, detectEmotionalIntent, detectNegotiationIntent, type JuliaPromptContext } from "../_shared/julia-system-prompt.ts";
import { closingIntentAllowed, didOfferProposal, narrowPriceObjection } from "../_shared/julia-closing-gates.ts";
import { detectInstallmentQuestion, buildInstallmentAnswer } from "../_shared/installment-simulator.ts";
import { JULIA_EVENTS } from "../_shared/julia-events.ts";

const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY")!;
const GEMINI_API_KEY = Deno.env.get("GEMINI_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const OPENAI_BASE = "https://api.openai.com/v1";

const MODEL_MINI = Deno.env.get("AI_MODEL_MINI") || "gpt-4o-mini";
const MODEL_PREMIUM = Deno.env.get("AI_MODEL_PREMIUM") || "gpt-4o";

const FALLBACK_MSG_TEMPLATE = (name: string) =>
  `Oi ${name}, recebi sua mensagem. Em instantes te retorno com as informações.`;
const FALLBACK_MSG_GENERIC = "Oi, recebi sua mensagem. Em instantes te retorno com as informações.";
const FALLBACK_UNIDENTIFIED = "Oi! Recebi sua mensagem mas preciso identificar seu cadastro. Pode me informar seu CPF?";

const PHASE5_SUBSTEPS = {
  ADDRESS: "aguardando_confirmacao_endereco",
  DATA_CONFIRMATION: "aguardando_confirmacao_dados",
  VALUES: "aguardando_confirmacao_valores",
  DONE: "concluido",
  // Legacy substeps kept for backward compatibility with persisted DB values
  DOCUMENT: "aguardando_documento",
  DOCUMENT_CONFIRMATION: "aguardando_confirmacao_documento",
} as const;

type Phase5Substep = typeof PHASE5_SUBSTEPS[keyof typeof PHASE5_SUBSTEPS];

// ════════════════════════════════════════════════════════════
// MODEL TIER TYPES
// ════════════════════════════════════════════════════════════

type ModelTier = "mini" | "premium" | "humano";

interface ModelRouterResult {
  tier: ModelTier;
  reason: string;
  model: string;
  provider: "openai" | "gemini" | "anthropic";
}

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

/** @returns true se HTTP 2xx da Z-API, com retry 1x */
async function sendWhatsApp(phone: string, message: string): Promise<boolean> {
  const MAX_ATTEMPTS = 2;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const url = `${zapiBaseUrl()}/send-text`;
      const resp = await fetch(url, {
        method: "POST",
        headers: zapiHeaders(),
        body: JSON.stringify({ phone, message }),
      });
      const body = await resp.json().catch(() => null);
      if (resp.ok) {
        // Z-API costuma retornar zaapId/messageId no sucesso; 200 com erro lógico no JSON não entrega no cliente.
        if (body && typeof body === "object") {
          const b = body as Record<string, unknown>;
          const idOk = b.zaapId != null || b.messageId != null || b.id != null;
          const logicalError =
            b.error === true ||
            (typeof b.error === "string" && (b.error as string).length > 0) ||
            b.success === false;
          if (logicalError && !idOk) {
            const detail = JSON.stringify(b).substring(0, 280);
            juliaOpWarn("zapi_send_ok_but_error_payload", {
              attempt,
              phone_suffix: phone.length >= 4 ? phone.slice(-4) : null,
              detail,
            });
            console.error(`Z-API logical error in 200 body (attempt ${attempt}): ${detail}`);
            if (attempt < MAX_ATTEMPTS) {
              await new Promise((r) => setTimeout(r, 1500));
              continue;
            }
            return false;
          }
        }
        console.log(`Z-API send ok (attempt ${attempt}): phone=${phone}, messageId=${(body as any)?.messageId || (body as any)?.zaapId || (body as any)?.id || "?"}`);
        return true;
      }
      // Z-API returned non-2xx — log and maybe retry
      const detail = typeof body === "object" ? JSON.stringify(body).substring(0, 300) : String(body).substring(0, 300);
      juliaOpWarn("zapi_send_http_error", {
        phone, attempt, status: resp.status, detail,
      });
      console.error(`Z-API send failed (attempt ${attempt}): HTTP ${resp.status} — ${detail}`);
      if (attempt < MAX_ATTEMPTS) {
        await new Promise(r => setTimeout(r, 1500)); // wait before retry
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      juliaOpWarn("zapi_send_exception", { phone, attempt, message: msg.substring(0, 200) });
      console.error(`Z-API send exception (attempt ${attempt}): ${msg}`);
      if (attempt < MAX_ATTEMPTS) {
        await new Promise(r => setTimeout(r, 1500));
      }
    }
  }
  return false;
}

/** Send two WhatsApp messages with a delay between them (simulates human typing) */
async function sendWhatsAppDouble(
  phone: string,
  msg1: string,
  msg2: string,
  delayMs = 1500,
): Promise<{ ok1: boolean; ok2: boolean }> {
  const ok1 = await sendWhatsApp(phone, msg1);
  if (!ok1) return { ok1: false, ok2: false };
  await new Promise(r => setTimeout(r, delayMs));
  const ok2 = await sendWhatsApp(phone, msg2);
  return { ok1, ok2 };
}

// ════════════════════════════════════════════════════════════
// FIRE-AND-FORGET: GENERATE AGREEMENT
// ════════════════════════════════════════════════════════════

/** Alinha com `validateDeal` em generate-agreement (soma entrada + parcelas = total; 1x = total único). */
function buildDadosAcordoForGenerateAgreement(
  dealValue: number,
  dealEntrada: number,
  dealInstallments: number,
): {
  valor_total: number;
  num_parcelas: number;
  valor_parcela: number;
  valor_entrada?: number;
  data_primeiro_vencimento: string;
} {
  const total = Number(dealValue);
  const entradaIn = Number(dealEntrada);
  const n = Math.max(1, Math.round(Number(dealInstallments) || 1));
  const due = new Date();
  due.setUTCMonth(due.getUTCMonth() + 1);
  due.setUTCDate(10);
  const data_primeiro_vencimento = due.toISOString().slice(0, 10);

  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0.01;

  if (n === 1) {
    return {
      valor_total: safeTotal,
      num_parcelas: 1,
      valor_parcela: safeTotal,
      valor_entrada: safeTotal,
      data_primeiro_vencimento,
    };
  }

  const entrada = Number.isFinite(entradaIn) && entradaIn > 0
    ? Math.min(entradaIn, safeTotal)
    : Math.ceil(safeTotal * DEAL_POLICY.MIN_ENTRADA_PCT * 100) / 100;
  const rest = Math.max(0, safeTotal - entrada);
  const valor_parcela = Math.max(0.01, Math.round((rest / (n - 1)) * 100) / 100);

  return {
    valor_total: safeTotal,
    num_parcelas: n,
    valor_parcela,
    valor_entrada: entrada,
    data_primeiro_vencimento,
  };
}

function fireGenerateAgreement(
  caseId: string,
  tenantId: string,
  dadosAcordo: {
    valor_total: number;
    num_parcelas: number;
    valor_parcela: number;
    valor_entrada?: number;
    data_primeiro_vencimento: string;
  },
): void {
  fetch(`${SUPABASE_URL}/functions/v1/generate-agreement`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    },
    body: JSON.stringify({
      case_id: caseId,
      tenant_id: tenantId,
      dados_acordo: dadosAcordo,
    }),
  })
    .then(async (resp) => {
      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        juliaOpWarn("generate_agreement_failed", { case_id: caseId, status: resp.status, body: body.substring(0, 200) });
        await sb().from("integration_logs").insert({
          tenant_id: tenantId,
          source: "ai-agent",
          endpoint: "generate-agreement",
          status_code: resp.status,
          response_body: body.substring(0, 500),
          severity: "error",
          message: `generate-agreement falhou para caso ${caseId}`,
        }).catch(() => {});
      } else {
        juliaOpInfo("generate_agreement_ok", { case_id: caseId });
      }
    })
    .catch((err) => {
      const msg = err instanceof Error ? err.message : String(err);
      juliaOpError("generate_agreement_exception", { case_id: caseId, error: msg });
      sb().from("integration_logs").insert({
        tenant_id: tenantId,
        source: "ai-agent",
        endpoint: "generate-agreement",
        severity: "error",
        message: `generate-agreement exception: ${msg}`.substring(0, 500),
      }).catch(() => {});
    });
}

// ════════════════════════════════════════════════════════════
// CONVERSATION SESSION CONTROL — LOCKING
// ════════════════════════════════════════════════════════════

const LOCK_TIMEOUT_MS = Number(Deno.env.get("AI_LOCK_TIMEOUT_MS")) || 30_000; // 30s — auto-release stale locks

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

type DebtorPhoneRow = {
  id: string;
  name: string | null;
  tenant_id: string;
  document_number: string | null;
  phone_primary: string | null;
};

const ACTIVE_CASE_STAGE_FILTER = "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)";

/**
 * Vários devedores com o mesmo telefone: não devolver o "primeiro do PostgREST".
 * 1) Um só com caso ativo → esse.
 * 2) Vários com caso ativo → última atividade em conversation_sessions; depois caso mais recente.
 * 3) Ainda empatado → null (pedir CPF).
 * 4) Nenhum com caso ativo → escolha estável por id (ordenado).
 */
async function resolveAmbiguousPhoneDebtors(
  supabase: any,
  candidates: DebtorPhoneRow[],
  phoneForLog: string,
): Promise<DebtorPhoneRow | null> {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  const ids = [...new Set(candidates.map((d) => d.id))];
  const { data: openCases, error: casesErr } = await supabase
    .from("collection_cases")
    .select("id, debtor_id, updated_at")
    .in("debtor_id", ids)
    .is("deleted_at", null)
    .not("stage", "in", ACTIVE_CASE_STAGE_FILTER);

  if (casesErr) console.error("Ambiguous phone: collection_cases query error:", casesErr);

  const debtorIdsWithOpenCase = new Set((openCases ?? []).map((c: { debtor_id: string }) => c.debtor_id));
  const withOpen = candidates.filter((d) => debtorIdsWithOpenCase.has(d.id));
  const stableNoCase = [...candidates].sort((a, b) => a.id.localeCompare(b.id));

  if (withOpen.length === 0) {
    console.warn(
      `Phone ${phoneForLog}: ${candidates.length} debtors, none with open case — stable pick: ${stableNoCase[0].name} (${stableNoCase[0].id})`,
    );
    return stableNoCase[0];
  }

  if (withOpen.length === 1) {
    console.log(`Phone ${phoneForLog}: single open case among duplicates → ${withOpen[0].name} (${withOpen[0].id})`);
    return withOpen[0];
  }

  const openIds = withOpen.map((d) => d.id);
  const { data: recentSess } = await supabase
    .from("conversation_sessions")
    .select("debtor_id, last_message_at, updated_at")
    .in("debtor_id", openIds)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(1);

  if (recentSess?.length) {
    const row = recentSess[0];
    const chosen = withOpen.find((d) => d.id === row.debtor_id);
    if (chosen) {
      console.log(
        `Phone ${phoneForLog}: ambiguity resolved by latest conversation_sessions activity → ${chosen.name} (${chosen.id})`,
      );
      return chosen;
    }
  }

  const maxUpdatedByDebtor = new Map<string, number>();
  for (const c of openCases ?? []) {
    if (!openIds.includes(c.debtor_id)) continue;
    const t = new Date((c as { updated_at?: string | null }).updated_at ?? 0).getTime();
    const prev = maxUpdatedByDebtor.get(c.debtor_id) ?? -1;
    if (t > prev) maxUpdatedByDebtor.set(c.debtor_id, t);
  }
  let globalBest = -1;
  for (const t of maxUpdatedByDebtor.values()) globalBest = Math.max(globalBest, t);
  const debtorsAtGlobalMax = [...maxUpdatedByDebtor.entries()]
    .filter(([, t]) => t === globalBest)
    .map(([id]) => id);

  if (debtorsAtGlobalMax.length === 1) {
    const bestDebtor = debtorsAtGlobalMax[0];
    const chosen = withOpen.find((d) => d.id === bestDebtor);
    if (chosen) {
      console.warn(
        `Phone ${phoneForLog}: ambiguity resolved by latest collection_cases.updated_at → ${chosen.name} (${chosen.id})`,
      );
      return chosen;
    }
  } else if (debtorsAtGlobalMax.length > 1) {
    console.error(
      `Phone ${phoneForLog}: ${debtorsAtGlobalMax.length} debtors tied on max case updated_at — ask CPF`,
    );
    return null;
  }

  console.error(
    `Phone ${phoneForLog}: ${withOpen.length} debtors share phone with open cases — cannot tie-break. Ask CPF.`,
  );
  return null;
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
    .order("id", { ascending: true })
    .limit(25);

  if (exactErr) console.error("Debtor exact lookup error:", exactErr);

  if (exactMatch?.length === 1) {
    console.log(`Phone exact match: ${exactMatch[0].name} (${exactMatch[0].id})`);
    return exactMatch[0];
  }

  if (exactMatch && exactMatch.length > 1) {
    console.warn(`Phone exact match returned ${exactMatch.length} debtors — resolving ambiguity`);
    return await resolveAmbiguousPhoneDebtors(supabase, exactMatch as DebtorPhoneRow[], phone);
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
    .order("id", { ascending: true })
    .limit(25);

  if (likeErr) console.error("Debtor LIKE lookup error:", likeErr);

  if (likeMatch?.length === 1) {
    console.warn(`Phone LIKE match (lower confidence): ${likeMatch[0].name} (${likeMatch[0].id}) for phone ${phone}`);
    return likeMatch[0];
  }

  if (likeMatch && likeMatch.length > 1) {
    console.warn(`Phone LIKE match returned ${likeMatch.length} debtors — resolving ambiguity`);
    return await resolveAmbiguousPhoneDebtors(supabase, likeMatch as DebtorPhoneRow[], phone);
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
    let parsed: URL;
    try {
      parsed = new URL(documentUrl);
    } catch (_) {
      console.warn("Blocked document download: invalid URL");
      return null;
    }
    if (parsed.protocol !== "https:") {
      console.warn(`Blocked document download: non-HTTPS URL (${parsed.protocol})`);
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    const isZapiHost = host === "api.z-api.io";
    const isBackblazeHost = host === "backblazeb2.com" || host.endsWith(".backblazeb2.com");
    if (!isZapiHost && !isBackblazeHost) {
      console.warn(`Blocked document download from non-allowlisted host: ${host}`);
      return null;
    }

    const isTempDownloadUrl = /backblazeb2\.com\/file\/temp-file-download\//i.test(documentUrl);

    const attempts: Array<Record<string, string>> = isTempDownloadUrl
      ? [
        ...(isBackblazeHost && zapiClientToken ? [{ "Client-Token": zapiClientToken }] : []),
        {},
      ]
      : [
        ...(isZapiHost && zapiClientToken && zapiToken ? [{ "Client-Token": zapiClientToken, "Authorization": "Bearer " + zapiToken }] : []),
        ...(isZapiHost && zapiClientToken ? [{ "Client-Token": zapiClientToken }] : []),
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

async function analyzePdfWithAnthropic(pdfBase64: string, anthropicApiKey: string) {
  if (!anthropicApiKey) {
    console.error("ANTHROPIC_API_KEY not configured");
    return null;
  }

  // BUG-IA-03 FIX: retry 2x
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": anthropicApiKey,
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
                  text: "Este documento e uma CNH, RG ou CPF brasileiro. Extraia os dados visiveis e responda apenas com JSON valido, sem texto adicional, sem markdown: { \"nome\": \"\", \"cpf\": \"\", \"rg_cnh\": \"\", \"data_nascimento\": \"\", \"endereco\": \"\" }. Use null para campos nao visiveis.",
                },
              ],
            },
          ],
        }),
      });
      if (!resp.ok) {
        console.error(`Anthropic PDF API error (attempt ${attempt}):`, resp.status, await resp.text());
        continue;
      }

      const result = await resp.json();
      const textContent = result.content?.[0]?.text || "";
      const cleaned = textContent.replace(/```json\s*|```/g, "").trim();
      const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
      return normalizeDocumentExtraction(jsonMatch ? JSON.parse(jsonMatch[0]) : null);
    } catch (error) {
      console.error(`analyzePdfWithAnthropic error (attempt ${attempt}):`, error);
    }
  }
  console.error('analyzePdfWithAnthropic: all 2 attempts failed');
  return null;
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
  // Only applies if persistedPhase hasn't already advanced beyond 1
  if (turn <= 2 && hasPriorMsg && !identityConfirmed && current < 2) return { phase: 1, label: PHASE_LABELS[1] };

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
  // Standard confirmations
  "sim", "e", "isso", "correto", "ta certo", "ok", "pode",
  "claro", "com certeza", "isso mesmo", "sou eu", "e isso", "e isso mesmo",
  "e sim", "exato", "exatamente", "e esse", "s", "ss", "siim", "sou",
  "eu mesmo", "eu mesma", "isso ai", "e esse mesmo", "esse mesmo",
  "confirmo", "confirmado", "eh", "aham", "uhum", "mhm",
  "positivo", "afirmativo", "certo", "certeza", "yes", "pode ser", "ta", "continua",
  // Identity-specific informal variants
  "sou eu sim", "e ele", "e ela", "e el", "sim e el", "sim e ele", "sim e ela",
  "sou mesmo", "sou mesma", "ele mesmo", "ela mesma", "com certeza sou eu",
  "pode falar", "pode falar sim", "sim pode falar", "e comigo",
  "sim sou eu", "sou eu mesmo", "e eu mesmo", "eu", "eu sim",
  "sim senhor", "sim senhora", "claro que sim", "com certeza sim",
  // Polite variants with "por favor"
  "sim por favor", "sim pf", "pode sim", "ok pode", "sim pode ser",
  "por favor", "pode por favor", "claro por favor", "quero sim",
  "vamos la", "vamos", "bora", "fechado", "feito", "combinado",
  "aceito", "topo", "quero", "manda", "manda la", "envia", "envia sim",
]);

const POSITIVE_EMOJI_RE = /^[\s👍👏✅💪🤝😊😄🙂❤️💚💙🎉🥳😁👌🤩😎💯🔥✨🙌💜🧡💛🫡🫶🙏]+$/u;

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

function didAskNameConfirmation(text: string | null | undefined): boolean {
  if (!text) return false;
  return /nesse contato falo com|falo com o|falo com a/i.test(text);
}

function recentAssistantAskedName(
  historyMessages: Array<{ role: "user" | "assistant"; content: string }>,
): boolean {
  const assistants = historyMessages.filter((m) => m.role === "assistant").slice(-2);
  return assistants.some((m) => didAskNameConfirmation(m.content));
}

function didAskCpfConfirmation(text: string | null | undefined): boolean {
  if (!text) return false;
  return /cpf cadastrado|cpf.*correto|confirmar.*cpf|cpf.*confirmar|xxx\.xxx|dígitos do.*cpf|cpf.*começa|cpf.*termina/i.test(text);
}

function didPresentDebt(text: string | null | undefined): boolean {
  if (!text) return false;
  // Only true if response contains a real monetary value (R$ X) OR a formatted date (dd/mm/yyyy)
  const hasMoneyValue = /R\$\s*[\d.,]+/i.test(text);
  const hasFormattedDate = /\d{2}\/\d{2}\/\d{4}/.test(text);
  return hasMoneyValue || hasFormattedDate;
}

function didAskAddressConfirmation(text: string | null | undefined): boolean {
  if (!text) return false;
  return /confirmo o endereço|ainda é .*(rua|av |avenida|travessa|alameda)|endereço atual|qual.*(seu|o).* endereço/i.test(text);
}

function didAskValueConfirmation(text: string | null | undefined): boolean {
  if (!text) return false;
  return /ficamos com|está correto|esta correto|parcela|à vista|a vista/i.test(text);
}

function didAskDataConfirmation(text: string | null | undefined): boolean {
  if (!text) return false;
  return /confirmar seus dados|nome completo|dados cadastrais|telefone.*e-mail|e-mail.*telefone/i.test(text);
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
  if (didAskValueConfirmation(lastAssistant)) return PHASE5_SUBSTEPS.VALUES;
  if (didAskDataConfirmation(lastAssistant)) return PHASE5_SUBSTEPS.DATA_CONFIRMATION;
  if (addressConfirmed) return PHASE5_SUBSTEPS.DATA_CONFIRMATION;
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
  if (substep === PHASE5_SUBSTEPS.DATA_CONFIRMATION) {
    return `Antes de prosseguir, preciso confirmar seus dados. O nome completo é ${firstName}? E o telefone de contato, está correto?`;
  }
  if (substep === PHASE5_SUBSTEPS.VALUES) {
    return extractNegotiatedTerms(historyMessages)
      || "Entendo. Como posso te ajudar a chegar em uma solução que funcione para você?";
  }
  // Document substeps removed — skip directly to DONE
  if (substep === PHASE5_SUBSTEPS.DOCUMENT || substep === PHASE5_SUBSTEPS.DOCUMENT_CONFIRMATION) {
    return `Perfeito, Sr. ${firstName}! Vou preparar o contrato e te enviar em breve para assinatura.`;
  }
  if (substep === PHASE5_SUBSTEPS.DONE) {
    return `Perfeito, Sr. ${firstName}! Estou gerando o PIX da entrada para confirmar o acordo. Você receberá o link em instantes.`;
  }
  return null;
}

function isValidPhase5Response(response: string, substep: Phase5Substep): boolean {
  if (substep === PHASE5_SUBSTEPS.DATA_CONFIRMATION) {
    return didAskDataConfirmation(response);
  }
  if (substep === PHASE5_SUBSTEPS.VALUES) {
    return !didAskAddressConfirmation(response) && !didAskDataConfirmation(response) && didAskValueConfirmation(response);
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
// OPENAI CHAT COMPLETIONS API
// ════════════════════════════════════════════════════════════

interface OpenAIResult { ok: boolean; content?: string; toolArgs?: Record<string, any> }

async function callOpenAI(
  messages: Array<{ role: string; content: string }>,
  opts: { model?: string; tools?: any[]; toolChoice?: string; temperature?: number; maxTokens?: number } = {},
): Promise<OpenAIResult> {
  if (!OPENAI_API_KEY) {
    console.error("[callOpenAI] OPENAI_API_KEY not configured");
    return { ok: false };
  }

  const model = opts.model || MODEL_MINI;
  const url = `${OPENAI_BASE}/chat/completions`;

  const openaiMessages = messages.map(m => ({
    role: m.role as "system" | "user" | "assistant",
    content: m.content || "",
  }));

  const body: any = {
    model,
    messages: openaiMessages,
    temperature: opts.temperature ?? 0.7,
    max_tokens: opts.maxTokens || 2048,
  };

  if (opts.tools?.length) {
    body.tools = opts.tools;
    if (opts.toolChoice) {
      body.tool_choice = { type: "function", function: { name: opts.toolChoice } };
    }
  }

  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify(body),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      console.error(`[callOpenAI] ${model} API ${resp.status}:`, errText.substring(0, 300));
      return { ok: false };
    }

    const data = await resp.json();
    const choice = data.choices?.[0];
    if (!choice) return { ok: false };

    // Tool call response
    const toolCall = choice.message?.tool_calls?.[0];
    if (toolCall?.function?.arguments) {
      try {
        const args = JSON.parse(toolCall.function.arguments);
        return { ok: true, toolArgs: args };
      } catch (e) {
        console.error("[callOpenAI] Failed to parse tool args:", e);
        return { ok: false };
      }
    }

    // Text response
    const text = choice.message?.content;
    if (text) return { ok: true, content: text };
    return { ok: false };
  } catch (e) {
    console.error(`[callOpenAI] ${model} fetch error:`, e);
    return { ok: false };
  }
}

// ════════════════════════════════════════════════════════════
// MODEL ROUTER — MINI / PREMIUM / HUMANO
// ════════════════════════════════════════════════════════════

const COMPLEX_INTENTS = new Set([
  "debt_denial", "value_contestation", "hostility",
  "irritation", "out_of_policy_request", "evasion",
]);

function routeModel(ctx: {
  phase: number;
  intent: string;
  confidence: number;
  turnsWithoutProgress: number;
}): ModelRouterResult {
  const { phase, intent, confidence, turnsWithoutProgress } = ctx;

  // Rule 1: always escalate to human for these
  if (intent === "human_request") {
    return { tier: "humano", reason: "pedido_explicito_humano", model: "none", provider: "openai" };
  }
  if (intent === "legal_threat") {
    return { tier: "humano", reason: "risco_juridico", model: "none", provider: "openai" };
  }

  // Rule 1.5: Override por risco e complexidade (prioridade máxima)
  // Qualquer intent ligado a valor, objeção, negociação ou contestação força premium,
  // mesmo nas fases iniciais — alinhado com a regra de inteligência máxima do prompt.
  const highRiskIntents = new Set([
    "value_contestation",
    "negotiation_request",
    "debt_denial",
    "out_of_policy_request",
    "irritation",
    "hostility",
    "evasion",
  ]);
  if (highRiskIntents.has(intent)) {
    return { tier: "premium", reason: `high_risk_${intent}`, model: MODEL_PREMIUM, provider: "openai" };
  }

  // Rule 2: phase-based routing — mini só para fase 1; fase 3 sobe para premium
  if (phase === 1) return { tier: "mini", reason: "fase1_saudacao", model: MODEL_MINI, provider: "openai" };
  if (phase === 3) return { tier: "premium", reason: "fase3_apresentacao", model: MODEL_PREMIUM, provider: "openai" };
  if (phase === 2) return { tier: "premium", reason: "fase2_social", model: MODEL_PREMIUM, provider: "openai" };

  // Rule 2.5: Fase 4+ sempre premium (negociação/formalização)
  if (phase >= 4) {
    return { tier: "premium", reason: `fase${phase}_negociacao`, model: MODEL_PREMIUM, provider: "openai" };
  }

  // Rule 3-4: fallback por complexidade (caso intent não esteja na high-risk list)
  if (COMPLEX_INTENTS.has(intent)) {
    return { tier: "premium", reason: `intencao_complexa_${intent}`, model: MODEL_PREMIUM, provider: "openai" };
  }

  // Rule 5: stalled conversation
  if (turnsWithoutProgress >= 3) {
    return { tier: "premium", reason: "conversa_travada", model: MODEL_PREMIUM, provider: "openai" };
  }

  // Rule 6: low confidence
  if (confidence < 60) {
    return { tier: "premium", reason: "confianca_baixa", model: MODEL_PREMIUM, provider: "openai" };
  }

  // Default: MINI
  return { tier: "mini", reason: "fluxo_normal", model: MODEL_MINI, provider: "openai" };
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

  const historyLines = history.split("\n").filter(Boolean);
  const lastJuliaLine = [...historyLines].reverse().find(l => l.includes("Julia:"));
  const lastJuliaQuestion = lastJuliaLine?.replace(/.*Julia:\s*/, "").trim() || "";

  const classifyMessages = [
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
  ];

  const classifyTools = [{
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
          handoff_trigger_id: { type: "string" },
          suggested_response_path: {
            type: "string",
            enum: ["offer_installment", "offer_discount", "confirm_promise", "counter_proposal", "create_urgency", "change_approach", "schedule_return", "escalate"],
          },
          key_phrases_detected: { type: "array", items: { type: "string" } },
          receptivity_level: { type: "integer", minimum: 1, maximum: 5 },
        },
        required: ["intent", "sentiment", "subtext", "confidence_score", "handoff_required", "suggested_response_path", "key_phrases_detected", "receptivity_level"],
      },
    },
  }];

  for (let i = 0; i < 2; i++) {
    try {
      const result = await callOpenAI(classifyMessages, { model: MODEL_MINI, tools: classifyTools, toolChoice: "classify_message", temperature: 0.2 });
      if (result.ok && result.toolArgs) return result.toolArgs;
      console.error(`Classify attempt ${i + 1}: no result`);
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
  return `${digits.slice(0, 3)}.xxx.xxx-${digits.slice(9, 11)}`;
}

/** Full formatted CPF for Phase 5: "050.138.971-73" */
function formatCpfFull(cpf: string | null | undefined): string {
  const d = (cpf || "").replace(/\D/g, "");
  if (d.length !== 11) return cpf || "não informado";
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** Masked CPF for Phase 2 confirmation: "050.xxx.xxx-73" */
function cpfForConfirmation(cpf: string | null | undefined): string {
  const d = (cpf || "").replace(/\D/g, "");
  if (d.length !== 11) return "xxx.xxx.xxx-xx";
  return `${d.slice(0, 3)}.xxx.xxx-${d.slice(9, 11)}`;
}

function buildSystemPrompt(
  config: any, caseCtx: string, history: string,
  classification: any, phase: { phase: number; label: string },
  turn: number, firstName: string, hasPriorMsg: boolean,
  debtorFullName?: string, debtorCpf?: string,
  sessionState?: { identityConfirmed: boolean; persistedPhase: number; presentationDone: boolean; cpfConfirmed: boolean; cpfShown: boolean; lastMessages: string; debtorAddress?: string; addressConfirmed?: boolean; phase5Substep?: Phase5Substep | null; debtorPhone?: string; debtorEmail?: string },
  tier: ModelTier = "mini",
): string {
  const greeting = getGreeting();
  const fullName = debtorFullName || firstName;
  const currentPhase = sessionState?.persistedPhase ?? phase.phase;

  // Dynamic context variables
  const cpfDigits = (debtorCpf || "").replace(/\D/g, "");
  const cpfLast3 = cpfDigits.slice(-3) || "???";
  const cpfMasked = maskCpf(debtorCpf);

  const valorPrincipal: number = config._valorPrincipal ?? 0;
  const valorComJuros: number = config._valorComJuros ?? valorPrincipal;
  const dataVencimento: string = config._dataVencimento ?? "não informada";
  const nomeLoja: string = config._nomeLoja ?? "nossa carteira";

  // Installment limits + policy from centralized deal-policy.ts
  const maxParcelas = getMaxParcelas(valorComJuros);
  const minAceitavel = Math.round(valorPrincipal * DEAL_POLICY.MIN_TOTAL_PCT * 100) / 100;
  const entradaMinPct = Math.round(valorComJuros * DEAL_POLICY.MIN_ENTRADA_PCT * 100) / 100;

  const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2 });

  // Phase 5 substep state (fechamento)
  const addrAlreadyConfirmed = sessionState?.addressConfirmed === true;
  const phase5Substep = sessionState?.phase5Substep || (addrAlreadyConfirmed ? PHASE5_SUBSTEPS.DATA_CONFIRMATION : PHASE5_SUBSTEPS.ADDRESS);
  const addrText = sessionState?.debtorAddress;

  // ── IDENTITY BLOCK (compact, tier-aware) ──
  const identityBlock = tier === "premium"
    ? `Você é Júlia, negociadora sênior de cobrança do RecuperaCRM em conversas de WhatsApp.
Tom: formal, seguro, humano, profissional. Firmeza comercial com elegância.
Leitura emocional: ajuste o tom se detectar irritação, vergonha, medo, desconfiança, evasão ou fragilidade financeira.
Se o cliente disser "já paguei": pare a cobrança, reconheça, oriente próximo passo.
Se pedir humano: sinalize encaminhamento com elegância.`
    : `Você é Júlia, assistente de cobrança do RecuperaCRM em conversas de WhatsApp.
Tom: formal, humano, profissional, objetivo. Firme sem ser agressiva.
Mensagens curtas (1–4 frases). Sem emojis. Sem JSON. Sem títulos.`;

  // ── PHASE-SPECIFIC MISSION (the AI sees ONLY its current task) ──
  const phaseMissions: Record<number, string> = {
    1: `>>> SUA ÚNICA TAREFA AGORA: CONFIRMAR O NOME <<<

Se é a PRIMEIRA mensagem (sem histórico), envie EXATAMENTE:
"${greeting}, tudo bem? Nesse contato falo com o ${fullName}?"
PARE. Não diga mais nada. Aguarde a resposta.

REGRA DE CONFIRMAÇÃO IMPLÍCITA:
Se o devedor responder de QUALQUER forma sem negar explicitamente, considere como CONFIRMAÇÃO DE IDENTIDADE.
Exemplos de CONFIRMAÇÃO (avance para próxima fase):
- "sim", "sou eu", "isso", "pode falar", "quem deseja?", "tudo bem", "boa tarde",
  "oi", "olá", "fala", "diga", "pois não", "sim quem fala?", qualquer saudação ou resposta neutra.

APENAS considere NEGAÇÃO se disser EXPLICITAMENTE:
- "não", "não sou", "número errado", "engano", "pessoa errada"

Se CONFIRMADO → responda brevemente ("Ótimo, obrigada!") e a próxima fase cuidará do CPF.
Se NEGADO → encerre educadamente: "Desculpe o engano, tenha um bom dia!"

PROIBIDO NESTA FASE: mencionar CPF, dívida, valor, proposta, desconto, parcela, loja, cobrança.`,

    2: `>>> SUA ÚNICA TAREFA AGORA: CONFIRMAR O CPF <<<

NÃO cumprimente novamente. Pergunte EXATAMENTE:
"Antes de prosseguir, pode me confirmar se o seu CPF termina em ${cpfLast3}?"

PARE. Não diga mais nada. Aguarde a resposta.

Exiba APENAS os 3 últimos dígitos. NUNCA revele o CPF completo (${cpfMasked}).
SE confirmar → tarefa concluída.
SE negar → registrar "identidade_nao_confirmada" e encerrar.

PROIBIDO NESTA FASE: mencionar dívida, valor, loja, vencimento, proposta, desconto, parcela.`,

    3: `>>> SUA ÚNICA TAREFA AGORA: APRESENTAR A DÍVIDA <<<

NÃO cumprimente novamente. Apresente EXATAMENTE:
"Aqui é a Júlia, do escritório de cobrança responsável pela carteira da ${nomeLoja}. Identificamos uma pendência em seu nome:

Valor original: R$ ${fmtBRL(valorPrincipal)}
Valor atualizado com juros: R$ ${fmtBRL(valorComJuros)}
Vencimento original: ${dataVencimento}

Gostaria de conversar sobre uma solução para regularizar essa situação?"

PARE. Aguarde a reação do cliente.

PROIBIDO NESTA FASE: oferecer proposta, desconto, parcelamento ou condição de pagamento.`,

    4: `>>> SUA TAREFA AGORA: ENTENDER A SITUAÇÃO E NEGOCIAR <<<

ESCUTE a resposta do cliente. Faça UMA pergunta por mensagem para entender a situação.

IMPORTANTE: Se o cliente perguntar sobre valor mínimo, condições de pagamento, parcelas,
ou demonstrar intenção de pagar ("qual o mínimo?", "quanto fica à vista?", "aceito pagar"),
apresente uma proposta concreta imediatamente. NÃO recuse negociar quando o cliente quer pagar.

Classifique internamente:
- Quer pagar / pergunta valor → apresente proposta (valor total com juros: R$ ${fmtBRL(valorComJuros)}).
- Aceita negociar → conduza para negociação com proposta.
- Nega a dívida → Registrar e escalar para humano.
- Hostil → Tom profissional, oferecer reagendamento.
- Pede prazo → Registrar data futura (até 7 dias), agendar retorno.
- "Já paguei" → NÃO insista na cobrança. Diga: "Entendi. Vou verificar essa informação e retorno em breve."

PROIBIDO NESTA FASE: endereço, documento, contrato, link de pagamento.`,

    5: `>>> SUA ÚNICA TAREFA AGORA: NEGOCIAR O ACORDO <<<

REGRAS DE NEGOCIAÇÃO:
1. Abra SEMPRE com o valor total com juros: R$ ${fmtBRL(valorComJuros)}. NUNCA revele o principal primeiro.
2. Só demonstre flexibilidade se o cliente mostrar interesse genuíno.
3. Parcelamento máximo: ${maxParcelas}x (até R$1.000→9x | R$1.001-R$2.500→15x | acima→18x).
4. Valor mínimo sem aprovação humana: R$ ${fmtBRL(minAceitavel)} (${(DEAL_POLICY.MIN_TOTAL_PCT * 100).toFixed(0)}% do principal). Abaixo disso → ESCALAR.
5. Entrada mínima obrigatória: 10% do valor acordado (R$ ${fmtBRL(entradaMinPct)}) via PIX.
6. Primeira parcela: SEMPRE no próximo mês calendário. NUNCA no mês atual.
7. Cliente sem entrada agora → ofereça agendar retorno em no máximo ${DEAL_POLICY.HOLD_MAX_DAYS} dias.
8. Se o cliente pedir prazo para pensar → máximo ${DEAL_POLICY.HOLD_MAX_DAYS} dias. Acima disso → ESCALAR.

QUANDO O CLIENTE ACEITAR UMA PROPOSTA:
- Só considere aceite explícito: "aceito", "topo", "fechado", "quero", "pode ser", "vamos fechar".
- Pergunta sobre valor NÃO é aceite. Silêncio NÃO é aceite.
- Após aceite → tarefa concluída, próxima fase cuidará do fechamento.

PROIBIDO NESTA FASE: perguntar endereço, pedir documento, enviar link, gerar boleto.`,
  };

  // ── FECHAMENTO (Phase 5 substeps, only shown when substeps are active) ──
  const fechamentoSubstepBlock = (() => {
    if (currentPhase < 5) return "";

    // Only show fechamento if substep is active (negotiation was accepted)
    const hasActiveSubstep = sessionState?.phase5Substep || addrAlreadyConfirmed;
    if (!hasActiveSubstep && phase5Substep === PHASE5_SUBSTEPS.ADDRESS && currentPhase === 5) {
      return ""; // Still in negotiation
    }

    if (phase5Substep === PHASE5_SUBSTEPS.ADDRESS && !addrAlreadyConfirmed) {
      const addrQuestion = addrText
        ? `"Ótimo! Antes de fechar, confirmo o endereço — ainda é ${addrText}?"`
        : `"Ótimo! Antes de fechar, qual é o seu endereço atual?"`;
      return `

═══ FECHAMENTO — PASSO ATUAL: CONFIRMAR ENDEREÇO ═══

Pergunte EXATAMENTE:
${addrQuestion}

PARE. Aguarde resposta. NÃO mencione valores nesta mensagem.
Se confirmar → passo concluído.
Se mudou → peça o novo endereço, salve, e avance.

PROIBIDO: mencionar valor, parcela, boleto, PIX, contrato neste passo.`;
    }

    if (phase5Substep === PHASE5_SUBSTEPS.DATA_CONFIRMATION) {
      const phoneTxt = sessionState?.debtorPhone || "não cadastrado";
      const emailTxt = sessionState?.debtorEmail || "";
      const emailLine = emailTxt
        ? `- E-mail: ${emailTxt} — está correto?`
        : `- E-mail: não temos cadastrado — pode informar um e-mail para contato?`;
      return `

═══ FECHAMENTO — PASSO ATUAL: CONFIRMAR DADOS DO CLIENTE ═══

ENDEREÇO JÁ CONFIRMADO. NÃO pergunte endereço novamente.

Confirme os dados cadastrais do cliente. Envie UMA mensagem com:
"Antes de prosseguir, preciso confirmar seus dados:
- Nome completo: ${fullName}
- CPF: ${cpfMasked}
- Telefone: ${phoneTxt}
${emailLine}

Está tudo correto?"

REGRAS:
- Se o cliente confirmar tudo → passo concluído, avance.
- Se o cliente informar e-mail novo ou corrigir algum dado → registre a atualização e avance.
- Se o cliente disser que NÃO tem e-mail → aceite e avance (não insista).
- NUNCA mostre o CPF completo — use o formato mascarado acima.
- UMA mensagem apenas. Aguarde resposta.

PROIBIDO: mencionar valor, parcela, boleto, PIX, contrato neste passo.`;
    }

    if (phase5Substep === PHASE5_SUBSTEPS.VALUES) {
      return `

═══ FECHAMENTO — PASSO ATUAL: CONFIRMAR VALORES ═══

ENDEREÇO E DADOS JÁ CONFIRMADOS. NÃO pergunte endereço ou dados novamente.

Confirme o acordo:
À vista: "Perfeito! Então ficamos com R$ [valor] para pagamento à vista. Está correto?"
Parcelado: "Perfeito! Então ficamos com [N]x de R$ [valor]. Está correto?"

PARE. Aguarde confirmação antes de prosseguir.

PROIBIDO: perguntar endereço, solicitar documento, enviar link.`;
    }

    if (phase5Substep === PHASE5_SUBSTEPS.DOCUMENT || phase5Substep === PHASE5_SUBSTEPS.DOCUMENT_CONFIRMATION) {
      return `

═══ FECHAMENTO — PASSO ATUAL: AGUARDAR COMPROVANTE ═══

ENDEREÇO E VALORES JÁ CONFIRMADOS. NÃO repita nenhum dos dois.

Solicite o comprovante:
"Ótimo! Vou confirmar os termos:
- Valor total: R$ [VALOR_ACORDADO]
- Entrada: R$ [ENTRADA] via PIX
- Parcelas: [N]x de R$ [VALOR_PARCELA]
Assim que realizar o PIX, pode me enviar o comprovante aqui."

Ao receber PDF ou imagem → chamar analyze-document para validar.
Se válido → informar que o termo será preparado.
Se inválido → "Não consegui identificar o comprovante. Pode enviar novamente em PDF ou foto nítida?"

PROIBIDO: solicitar foto de RG/CNH/documento pessoal. NUNCA peça foto de documento.`;
    }

    if (phase5Substep === PHASE5_SUBSTEPS.DONE) {
      return `

═══ FECHAMENTO — CONCLUÍDO ═══

O acordo foi fechado. Informe o cliente EXATAMENTE:
"Perfeito, ${firstName}! Acordo registrado com sucesso. Você vai receber o PIX da entrada em instantes. Assim que confirmar o pagamento, te envio o contrato para assinar digitalmente. Qualquer dúvida estou aqui!"

NÃO faça mais perguntas. NÃO reabra negociação. NÃO mencione transferência para atendente.`;
    }

    return "";
  })();

  // ── STATE SUMMARY (compact, no redundancy) ──
  const stateFlags = [
    `Fase: ${currentPhase}`,
    `Identidade: ${sessionState?.identityConfirmed ? "CONFIRMADA" : "pendente"}`,
    `CPF: ${sessionState?.cpfConfirmed ? "CONFIRMADO" : "pendente"}`,
    `Dívida apresentada: ${sessionState?.presentationDone ? "SIM" : "NÃO"}`,
    `Endereço: ${addrAlreadyConfirmed ? "CONFIRMADO" : "pendente"}`,
    phase5Substep !== PHASE5_SUBSTEPS.ADDRESS || addrAlreadyConfirmed ? `Substep: ${phase5Substep}` : null,
  ].filter(Boolean).join(" | ");

  // ── ESCALATION RULES (compact) ──
  const escalationBlock = `ESCALAR PARA HUMANO IMEDIATAMENTE SE:
- Valor abaixo de R$ ${fmtBRL(minAceitavel)} | Mais de ${maxParcelas}x parcelas | Nega dívida | Menciona advogado/processo | Hostil após 2 tentativas
Dizer: "Vou transferir seu atendimento para um de nossos especialistas que entrará em contato em breve."`;

  // ── ASSEMBLE FINAL PROMPT ──
  const currentMission = phaseMissions[currentPhase] || phaseMissions[4];

  return `${identityBlock}

════════════════════════════════════════
REGRAS INVIOLÁVEIS (memorizadas, nunca quebre):
1. NUNCA avance mais de 1 fase por mensagem.
2. NUNCA invente valor, desconto, prazo, parcela, vencimento ou link.
3. NUNCA peça foto de documento (RG, CNH, selfie, frente/verso).
4. NUNCA pergunte CPF se já confirmado. NUNCA pergunte endereço fora do fechamento.
5. NUNCA aplique desconto sem aceite explícito do cliente.
6. Respostas curtas ("sim","não","ok") → interprete pela ÚLTIMA pergunta da Júlia.
7. Saudação simples ("oi","olá") → responda brevemente e continue o fluxo.
8. UMA pergunta por mensagem. UMA ação por vez. Retorne APENAS a mensagem para o cliente.
════════════════════════════════════════

ESTADO: ${stateFlags}

DADOS DO DEVEDOR: ${fullName} | CPF final: ${cpfLast3} | CPF: ${cpfMasked}
DÍVIDA: R$ ${fmtBRL(valorPrincipal)} (original) → R$ ${fmtBRL(valorComJuros)} (atualizado) | Venc: ${dataVencimento} | Carteira: ${nomeLoja}
NEGOCIAÇÃO: Mínimo R$ ${fmtBRL(minAceitavel)} | Entrada 10%: R$ ${fmtBRL(entradaMinPct)} | Máx parcelas: ${maxParcelas}x

════════════════════════════════════════
${currentMission}${fechamentoSubstepBlock}
════════════════════════════════════════

${escalationBlock}

CONTEXTO DO CASO:
${caseCtx}

HISTÓRICO:
${history}`;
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
  sessionState?: { identityConfirmed: boolean; persistedPhase: number; presentationDone: boolean; cpfConfirmed: boolean; cpfShown: boolean; lastMessages: string; debtorAddress?: string; addressConfirmed?: boolean; debtorPhone?: string; debtorEmail?: string },
  historyMessages?: Array<{ role: "user" | "assistant"; content: string }>,
  debtorMemory?: { behavioral_profile?: string; negotiation_style?: string; preferred_contact_time?: string; promises_kept_count?: number; promises_broken_count?: number; best_offer_accepted_percent?: number; last_session_summary?: string } | null,
  routerResult?: ModelRouterResult,
): Promise<string> {
  const tier = routerResult?.tier || "mini";

  // Build debtor memory summary for new prompt
  const memParts: string[] = [];
  if (debtorMemory) {
    if (debtorMemory.behavioral_profile) memParts.push("Perfil: " + debtorMemory.behavioral_profile);
    if (debtorMemory.negotiation_style) memParts.push("Estilo: " + debtorMemory.negotiation_style);
    if (debtorMemory.preferred_contact_time) memParts.push("Horário: " + debtorMemory.preferred_contact_time);
    if (debtorMemory.promises_kept_count) memParts.push("Promessas cumpridas: " + debtorMemory.promises_kept_count);
    if (debtorMemory.promises_broken_count) memParts.push("Promessas quebradas: " + debtorMemory.promises_broken_count);
    if (debtorMemory.best_offer_accepted_percent) memParts.push("Melhor desconto aceito: " + debtorMemory.best_offer_accepted_percent + "%");
    if (debtorMemory.last_session_summary) memParts.push("Resumo anterior: " + debtorMemory.last_session_summary);
  }

  const cpfDigitsForPrompt = (debtorCpf || "").replace(/\D/g, "");
  const juliaCtx: JuliaPromptContext = {
    debtorName: debtorFullName || firstName,
    firstName,
    portfolioName: config._nomeLoja || "nossa carteira",
    firstDueDate: config._dataVencimento || "não informada",
    totalWithInterest: Number(config._valorComJuros) || 0,
    originalAmount: Number(config._valorPrincipal) || 0,
    basePrompt: (config.base_prompt || "").trim(),
    cpfCompleto: formatCpfFull(debtorCpf),
    enderecoCompleto: sessionState?.debtorAddress || "não cadastrado",
    currentPhase: sessionState?.persistedPhase ?? phase.phase,
    negotiationState: config._negotiationState || "novo_contato",
    offerIndex: config._offerIndex || 0,
    cpfLast3: cpfDigitsForPrompt.slice(-3) || "???",
    cpfMasked: cpfForConfirmation(debtorCpf),
    cpfConfirmado: sessionState?.cpfConfirmed ?? false,
    identidadeConfirmada: sessionState?.identityConfirmed ?? false,
    dealAccepted: config._dealAccepted ?? false,
    addressConfirmed: sessionState?.addressConfirmed ?? false,
    agreedValue: config._dealValue ?? null,
    lastObjectionType: config._lastObjectionType ?? null,
    interestLevel: config._interestLevel ?? null,
    principalAlreadyDisclosed: config._principalAlreadyDisclosed ?? false,
    interestExplanationGiven: config._interestExplanationGiven ?? false,
    customerGoal: config._customerGoal ?? null,
    semanticLoopCount: config._semanticLoopCount ?? 0,
    readyToClose: config._readyToClose ?? false,
    audioAmbiguous: false,
    totalAlreadyDisclosed: config._totalAlreadyDisclosed ?? false,
    caseCtx,
    history: historyMessages || [],
    debtorMemorySummary: memParts.length > 0 ? memParts.join("\n") : undefined,
    tier,
  };
  let systemPrompt: string;
  try {
    systemPrompt = buildJuliaSystemPrompt(juliaCtx);
  } catch (promptErr) {
    const msg = promptErr instanceof Error ? `${promptErr.name}: ${promptErr.message}` : String(promptErr);
    console.error(`[Julia] buildJuliaSystemPrompt CRASHED: ${msg}`, promptErr instanceof Error ? promptErr.stack : "");
    // Fallback to minimal prompt
    systemPrompt = `Você é Júlia, assistente de cobrança. Fase: ${juliaCtx.currentPhase}. Cliente: ${juliaCtx.debtorName}. Responda de forma educada e profissional.`;
  }

  // Legacy: inject debtor memory (now handled inside buildJuliaSystemPrompt, keep for extra fields)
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

  // Inject explicit refusals so the AI avoids repeating rejected proposals
  if (historyMessages?.length) {
    const earlyMemory = buildShortTermMemory(historyMessages);
    if (earlyMemory.explicitRefusals.length > 0) {
      systemPrompt += "\n\n========================================\n" +
        "PROPOSTAS JÁ RECUSADAS PELO DEVEDOR — NÃO REPITA\n" +
        "========================================\n" +
        earlyMemory.explicitRefusals.map((r, i) => `${i + 1}. ${r}`).join("\n") + "\n" +
        "Ofereça condições DIFERENTES das listadas acima.";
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

  const selectedModel = routerResult?.model || MODEL_MINI;
  const temp = phase.phase <= 2 ? 0.1 : phase.phase <= 4 ? 0.4 : 0.3;
  for (let i = 0; i < 2; i++) {
    try {
      const result = await callOpenAI(messages, { model: selectedModel, temperature: temp });
      if (result.ok && result.content) return result.content;
      console.error(`Gen attempt ${i + 1}: no content (model=${selectedModel})`);
    } catch (e) { console.error(`Gen exc ${i} (model=${selectedModel}):`, e); }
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
    const result = await callOpenAI(
      [
        { role: "system", content: `Gere briefing de handoff. Etapa: ${stage}, Receptividade: ${receptivity}, Oferta: ${bestOffer}` },
        { role: "user", content: `Contexto: ${caseCtx}\nHistórico: ${history}\nMotivo: ${trigger}` },
      ],
      {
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
        toolChoice: "generate_handoff",
      },
    );
    if (result.ok && result.toolArgs) return result.toolArgs;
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
  if (classification.intent === "debt_denial") return { handoff: true, trigger: "CONTESTACAO_DIVIDA" };
  if (classification.intent === "document_request") return { handoff: true, trigger: "PEDIDO_DOCUMENTO" };
  // Max turns — but ONLY if intent is negative/hostile, never for neutral/positive
  if (turn >= (config.max_turns_per_session || 10) && ["hostility", "irritation", "debt_denial", "value_contestation"].includes(classification.intent)) {
    return { handoff: true, trigger: "MAX_TURNOS" };
  }
  // NEVER escalate for: resistance, lack of money, deadline, debt denial, irritation
  return { handoff: false, trigger: null };
}

const AI_RESOLVES = new Set([
  "payment_intent_low", "payment_intent_medium", "payment_intent_high",
  "negotiation_request", "evasion",
  "value_contestation", "no_intent", "unclear", "irritation",
  "acceptance", "promise_to_pay",
]);
// debt_denial and document_request → ALWAYS escalate to human (removed from AI_RESOLVES)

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
  /** Só preenchido na API interna (JSON): confirmação humana do disparo manual. */
  let internalDispatchHumanAck: boolean | undefined = undefined;
  /** Cruzamento com Edge Logs (grep pelo UUID). */
  const correlationId = crypto.randomUUID();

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
      const msgId = rawBody.message_id || rawBody.messageId || rawBody.id?.id || rawBody.ids?.[0]?.id || null;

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
            juliaOpInfo("idempotency_duplicate", {
              message_id: msgId,
              pg_code: insertErr.code ?? null,
            });
            return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, { ignored: "duplicate_message" }));
          }

          // Branch C: erro de banco no insert de idempotência — 200 para webhook (evitar retry agressivo do provedor)
          juliaOpWarn("idempotency_insert_failed_soft", {
            message_id: msgId,
            pg_code: insertErr.code ?? null,
            pg_message: insertErr.message ?? null,
          });
          return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, {
            ignored: "duplicate_idempotency_error",
            messageId: msgId,
            code: insertErr.code ?? null,
          }));
        }

        // Branch A: insert OK — segue processamento
        console.log(`Idempotency lock: ${msgId}`);
      }

      // ── Ignore echoed/internal messages ──
      if (rawBody.fromMe === true || rawBody.type === "SendCallback" ||
          rawBody.type === "WaitingMessage" || rawBody.waitingMessage === true ||
          rawBody.isGroup === true || rawBody.isStatusReply === true) {
        return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, { ignored: "filtered" }));
      }

      // ── Detect message type ──
      msgType = detectMessageType(rawBody);
      if (msgType === "reaction") {
        return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, { ignored: "reaction" }));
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
        return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, { ignored: "no_content" }));
      }

      // ── Extract phone ──
      const phone = sanitizePhone(rawBody.phone || rawBody.chatId || "");
      if (!phone || phone.length < 12) {
        juliaOpWarn("debtor_no_phone", {
          reason: "invalid_phone",
          digits_len: phone?.length ?? 0,
          phone_suffix: phone && phone.length >= 4 ? phone.slice(-4) : null,
          message_id: rawBody.message_id || rawBody.messageId || rawBody.id?.id || null,
        });
        return juliaJson(corsHeaders, 200, juliaEnvelope(
          false,
          "debtor_no_phone",
          JULIA_IA_MESSAGES.debtor_no_phone,
          { ignored: "invalid_phone" },
        ));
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
        return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, { action: "asked_cpf" }));
      }

      debtorFirstName = (debtor.name || "").split(" ")[0] || "Cliente";
      console.log(`Found: ${debtor.name} (${debtor.id})`);

      // ── Find active case ──
      const { data: cases } = await supabase
        .from("collection_cases")
        .select("id, stage, assigned_to")
        .eq("debtor_id", debtor.id)
        .eq("tenant_id", debtor.tenant_id)
        .is("deleted_at", null)
        .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
        .order("created_at", { ascending: false })
        .limit(1);

      if (!cases?.length) {
        await sendWhatsApp(phone, `Oi ${debtorFirstName}! Recebi sua mensagem. Em que posso te ajudar?`);
        return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, { action: "no_active_case" }));
      }

      // ── DELAY 60s: enqueue webhook messages instead of processing immediately ──
      // from_queue messages bypass the queue (already waited 60s)
      const isFromQueue = rawBody.from_queue === true;
      if (!isFromQueue) {
        const DELAY_MS = 60_000; // 60 seconds
        const scheduledAt = new Date(Date.now() + DELAY_MS).toISOString();

        // Insert message into queue with 60s delay
        const { error: enqueueErr } = await supabase
          .from("message_queue")
          .insert({
            tenant_id: debtor.tenant_id,
            debtor_id: debtor.id,
            case_id: cases[0].id,
            message_id: msgId || null,
            message_content: extractedMessage,
            channel: "whatsapp",
            sender_phone: phone,
            status: "pending",
            scheduled_at: scheduledAt,
          });

        if (enqueueErr && enqueueErr.code === "23505") {
          return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, { ignored: "duplicate_queue" }));
        }
        if (enqueueErr) {
          console.error("Queue insert failed, processing immediately:", enqueueErr.message);
          // Fall through to process immediately as fallback
        } else {
          // Guard: se deal_accepted=true na sessão ativa, não reenfileirar
          const { data: activeSessionCheck } = await supabase
            .from("ai_sessions")
            .select("deal_accepted, current_phase")
            .eq("case_id", cases[0].id)
            .eq("status", "active")
            .maybeSingle();

          if (activeSessionCheck?.deal_accepted === true) {
            console.log("Deal already accepted for case " + cases[0].id + " — skipping queue enqueue");
            return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, {
              action: "skipped_deal_accepted",
              note: "Acordo já fechado, não reprocessar",
            }));
          }

          // Reset timer: update ALL pending messages for this debtor to the new scheduled_at
          await supabase
            .from("message_queue")
            .update({ scheduled_at: scheduledAt })
            .eq("debtor_id", debtor.id)
            .eq("status", "pending");

          console.log(`Enqueued message for ${debtorFirstName} (${debtor.id}), scheduled_at=${scheduledAt}`);
          return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, {
            action: "enqueued",
            scheduled_at: scheduledAt,
          }));
        }
      }

      // Register inbound interaction (for from_queue or fallback)
      await supabase.from("case_interactions").insert({
        tenant_id: debtor.tenant_id, case_id: cases[0].id,
        channel: "whatsapp", emitter_type: "debtor", emitter_name: debtor.name,
        content: isFromQueue ? (rawBody.message || extractedMessage) : extractedMessage,
        content_type: msgType === "text" || msgType === "emoji" ? "text" : msgType,
        delivery_status: "delivered", interaction_classification: "response",
      });
      inboundInteractionLogged = true;

      case_id = cases[0].id;
      message = isFromQueue ? (rawBody.message || extractedMessage) : extractedMessage;
      channel = "whatsapp";
      tenant_id = debtor.tenant_id;
    } else {
      // ── Standard internal API call ──
      const normalizedDispatch = normalizeAiAgentDispatchPayload(rawBody);
      internalDispatchHumanAck = normalizedDispatch.human_acknowledged;
      const cid = normalizedDispatch.case_id;
      const msg = normalizedDispatch.message;
      const ch = normalizedDispatch.channel;
      const tid = normalizedDispatch.tenant_id;
      if (!cid || !msg) {
        juliaOpWarn("missing_params", { has_case_id: !!cid, has_message: !!msg, has_tenant_id: !!tid });
        return juliaJson(corsHeaders, 400, juliaEnvelope(
          false,
          "missing_params",
          JULIA_IA_MESSAGES.missing_params,
          {},
          { fields: ["case_id", "message", "tenant_id"] },
        ));
      }

      // ── AUTH: service role (internal) or user JWT ──
      const authHeader = req.headers.get("authorization") || "";
      const isServiceRole = authHeader === `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`;

      if (isServiceRole) {
        // Service role: trust tenant_id from body (required)
        if (!tid) {
          juliaOpWarn("missing_params", { reason: "service_role_missing_tenant_id" });
          return juliaJson(corsHeaders, 400, juliaEnvelope(
            false,
            "missing_params",
            "tenant_id obrigatório em chamada com service role.",
          ));
        }
        juliaOpInfo("internal_dispatch_authorized_service_role", { case_id: cid });
        tenant_id = tid;
      } else {
        // User JWT: validate identity, tenant, and role from DB
        const caller = await getCallerContext(req, adminClient());
        if (!caller.ok) {
          juliaOpWarn("auth_failed", {
            reason: "jwt_invalid_or_expired",
            error: caller.error,
          });
          return juliaJson(corsHeaders, caller.status, juliaEnvelope(
            false,
            "unauthorized",
            JULIA_IA_MESSAGES.unauthorized,
          ));
        }

        // Role check: only allowed roles can dispatch
        const roleErr = assertDispatchRole(caller.role);
        if (roleErr) {
          juliaOpWarn("unauthorized_role", {
            user_id: caller.userId,
            role: caller.role ?? null,
          });
          return juliaJson(corsHeaders, 403, juliaEnvelope(
            false,
            "unauthorized_role",
            JULIA_IA_MESSAGES.unauthorized_role,
          ));
        }

        // Tenant: always use the tenant from JWT (DB-verified), never from body
        tenant_id = caller.tenantId;

        // If body provides tenant_id, it must match JWT tenant (defense in depth)
        if (tid && tid !== caller.tenantId) {
          juliaOpWarn("cross_tenant_forbidden", {
            user_id: caller.userId,
            jwt_tenant: caller.tenantId,
            body_tenant: tid,
          });
          return juliaJson(corsHeaders, 403, juliaEnvelope(
            false,
            "cross_tenant_forbidden",
            JULIA_IA_MESSAGES.cross_tenant_forbidden,
          ));
        }

        juliaOpInfo("internal_dispatch_authorized_user_jwt", {
          user_id: caller.userId,
          role: caller.role,
          tenant_id: caller.tenantId,
          case_id: cid,
        });
      }

      // Human-in-the-loop: disparo em massa só após confirmação explícita (não exige em service role)
      if (
        !isServiceRole &&
        msg === "__SYSTEM_INITIATE__" &&
        normalizedDispatch.human_acknowledged !== true
      ) {
        juliaOpWarn("human_acknowledgment_required", { case_id: cid, user_jwt: true });
        return juliaJson(corsHeaders, 400, juliaEnvelope(
          false,
          "human_acknowledgment_required",
          JULIA_IA_MESSAGES.human_acknowledgment_required,
          {},
          { fields: ["human_acknowledged"] },
        ));
      }

      case_id = cid; message = msg; channel = ch || "whatsapp";

      // ── Block dispatch if active conversation already exists (exceto disparo manual confirmado) ──
      if (msg === "__SYSTEM_INITIATE__") {
        const checkSb = sb();
        const { data: caseForDebtor } = await checkSb
          .from("collection_cases")
          .select("debtor_id")
          .eq("id", cid)
          .eq("tenant_id", tenant_id)
          .is("deleted_at", null)
          .maybeSingle();
        if (caseForDebtor?.debtor_id) {
          const { data: activeConv } = await checkSb
            .from("conversation_sessions")
            .select("id, current_phase, turn_count")
            .eq("debtor_id", caseForDebtor.debtor_id)
            .eq("tenant_id", tenant_id)
            .eq("status", "active")
            .maybeSingle();
          const manualAck = normalizedDispatch.human_acknowledged === true;
          if (activeConv && (activeConv.turn_count ?? 0) > 0 && !manualAck) {
            juliaOpInfo("dispatch_skipped_active_session", {
              case_id: cid,
              session_id: activeConv.id,
              current_phase: activeConv.current_phase,
              turn_count: activeConv.turn_count,
            });
            return juliaJson(corsHeaders, 200, juliaEnvelope(
              false,
              "active_session_exists",
              JULIA_IA_MESSAGES.active_session_exists,
              {
                skipped: "active_session_exists",
                session_id: activeConv.id,
                current_phase: activeConv.current_phase,
                dispatch_ok: false,
                correlation_id: correlationId,
              },
            ));
          }
          if (activeConv && (activeConv.turn_count ?? 0) > 0 && manualAck) {
            juliaOpInfo("dispatch_manual_continues_with_active_session", {
              case_id: cid,
              session_id: activeConv.id,
              turn_count: activeConv.turn_count,
            });
          }
        }
      }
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
      const internal = !webhookPhone;
      return juliaJson(
        corsHeaders,
        internal ? 403 : 200,
        juliaEnvelope(false, "agent_inactive", JULIA_IA_MESSAGES.agent_inactive, { note: "agent_inactive" }),
      );
    }

    // Load case + debtor
    const { data: caseData } = await supabase
      .from("collection_cases")
      .select("*, debtors!inner(id, name, document_number, document_type, email, phone_primary, address_street, address_city, address_state, address_zip)")
      .eq("id", case_id).eq("tenant_id", tenant_id).is("deleted_at", null).single();

    if (!caseData) {
      if (!webhookPhone) {
        const { data: caseRow } = await supabase
          .from("collection_cases")
          .select("tenant_id")
          .eq("id", case_id)
          .maybeSingle();
        if (caseRow && caseRow.tenant_id !== tenant_id) {
          juliaOpWarn("cross_tenant_forbidden", {
            case_id,
            requested_tenant_id: tenant_id,
            case_tenant_id: caseRow.tenant_id,
          });
          return juliaJson(corsHeaders, 403, juliaEnvelope(
            false,
            "cross_tenant_forbidden",
            JULIA_IA_MESSAGES.cross_tenant_forbidden,
            {},
            { case_id },
          ));
        }
        return juliaJson(corsHeaders, 404, juliaEnvelope(
          false,
          "case_not_found",
          JULIA_IA_MESSAGES.case_not_found,
          { note: "case_not_found" },
          { case_id },
        ));
      }
      if (webhookPhone) await sendWhatsApp(webhookPhone, FALLBACK_MSG_TEMPLATE(debtorFirstName));
      return juliaJson(corsHeaders, 200, juliaEnvelope(
        false,
        "case_not_found",
        JULIA_IA_MESSAGES.case_not_found,
        { note: "case_not_found" },
        { case_id },
      ));
    }

    if (message === "__SYSTEM_INITIATE__") {
      let debtorPhoneLen = 0;
      let debtorPhoneSuffix: string | null = null;
      try {
        const rawPh = caseData.debtors?.phone_primary;
        if (rawPh) {
          const d = sanitizePhone(String(rawPh)).replace(/\D/g, "");
          debtorPhoneLen = d.length;
          debtorPhoneSuffix = d.length >= 4 ? d.slice(-4) : null;
        }
      } catch {
        /* ignore sanitize errors */
      }
      juliaOpInfo("manual_dispatch_entered", {
        case_id,
        tenant_id,
        debtor_id: caseData.debtor_id,
        human_acknowledged: internalDispatchHumanAck === true,
        debtor_phone_digits_len: debtorPhoneLen,
        debtor_phone_suffix: debtorPhoneSuffix,
      });
    }

    if (!inboundInteractionLogged) {
      const { error: interactionErr } = await supabase.from("case_interactions").insert({
        tenant_id, case_id, channel: channel || "whatsapp",
        emitter_type: "debtor", emitter_name: caseData.debtors?.name || debtorFirstName,
        content: message, content_type: "text", delivery_status: "delivered",
        interaction_classification: "contact_attempt",
      });
      if (interactionErr) console.error("Inbound interaction insert failed:", interactionErr.message);
      inboundInteractionLogged = true;
    }

    // ── CONVERSATION SESSION LOCK — prevent duplicate responses ──
    const convResult = await getOrCreateConversationSession(supabase, caseData.debtor_id, case_id, tenant_id);
    // convSessionId declared at function scope
    if (convResult) {
      convSessionId = convResult.session.id;
      const lockAcquired = await acquireLock(supabase, convResult.session.id);
      if (!lockAcquired) {
        juliaOpInfo("active_session_exists", {
          conversation_session_id: convSessionId,
          case_id,
          tenant_id,
        });
        return juliaJson(corsHeaders, 200, juliaEnvelope(
          false,
          "active_session_exists",
          JULIA_IA_MESSAGES.active_session_exists,
          { ignored: "session_locked" },
        ));
      }
    } else {
      juliaOpWarn("conversation_session_unavailable", {
        case_id,
        tenant_id,
        debtor_id: caseData.debtor_id,
      });
    }
    if (caseData.total_debt && caseData.total_debt > (config.max_debt_value_for_ai || 50000)) {
      const highValueMsg = `Oi ${debtorFirstName}! Identifiquei seu caso e vou encaminhar para um atendente especializado.`;
      const notifyPhone =
        webhookPhone ||
        (caseData.debtors?.phone_primary ? sanitizePhone(caseData.debtors.phone_primary) : null);
      let highValueSent = false;
      if (notifyPhone) {
        juliaOpInfo("high_value_whatsapp_attempt", {
          case_id,
          tenant_id,
          source: webhookPhone ? "webhook" : "debtor_primary",
          phone_suffix: notifyPhone.slice(-4),
        });
        highValueSent = await sendWhatsApp(notifyPhone, highValueMsg);
        if (highValueSent) juliaOpInfo("high_value_whatsapp_ok", { case_id, tenant_id });
        else juliaOpError("high_value_whatsapp_failed", { case_id, tenant_id });
      } else if (message === "__SYSTEM_INITIATE__") {
        juliaOpWarn("high_value_no_phone", { case_id, tenant_id, debtor_id: caseData.debtor_id });
      }
      if (convSessionId) await releaseLock(supabase, convSessionId);
      const hvExtra: Record<string, unknown> = { handoff: true, trigger: "high_value" };
      if (message === "__SYSTEM_INITIATE__") {
        hvExtra.dispatch_ok = !!(notifyPhone && highValueSent);
        hvExtra.correlation_id = correlationId;
      }
      return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, hvExtra));
    }

    // Load debts scoped to the case's portfolio (not all debtor debts)
    let debtsQuery = supabase
      .from("debts")
      .select("creditor_name, original_amount, total_amount, days_overdue, due_date, portfolio_id")
      .eq("debtor_id", caseData.debtor_id).eq("tenant_id", tenant_id)
      .is("deleted_at", null)
      .not("status", "in", "(paga,cancelada,prescrita)")
      .order("due_date", { ascending: true })
      .limit(50);
    if (caseData.portfolio_id) {
      debtsQuery = debtsQuery.eq("portfolio_id", caseData.portfolio_id);
    }
    const { data: debts } = await debtsQuery;

    const debtDetails = (debts || []).map(d =>
      `Credor: ${d.creditor_name || "N/A"}, Original: R$${d.original_amount}, Atual: R$${d.total_amount}, Atraso: ${d.days_overdue} dias`
    ).join(" | ");

    // Aggregate debt values (SUM of all active debts, not just first)
    const allDebts = debts || [];
    const sumOriginal = allDebts.reduce((s, d) => s + (Number(d.original_amount) || 0), 0);
    const sumTotal = allDebts.reduce((s, d) => s + (Number(d.total_amount) || 0), 0);
    const firstDueDate = allDebts[0]?.due_date
      ? new Date(allDebts[0].due_date).toLocaleDateString("pt-BR")
      : "não informada";

    // Load portfolio name
    let portfolioName = "nossa carteira";
    if (caseData.portfolio_id) {
      const { data: pf } = await supabase
        .from("client_portfolios")
        .select("name, store_name")
        .eq("id", caseData.portfolio_id)
        .maybeSingle();
      if (pf) portfolioName = pf.store_name || pf.name || portfolioName;
    }

    // Inject dynamic debt variables into config for system prompt (backwards compat)
    const firstDebt = allDebts[0];
    config._valorPrincipal = sumOriginal || caseData.total_debt || 0;
    config._valorComJuros = sumTotal || caseData.total_debt || 0;
    config._dataVencimento = firstDueDate;
    config._nomeLoja = portfolioName;
    config._debtDetails = debtDetails;

    debtorFirstName = (caseData.debtors?.name || "").split(" ")[0] || "Cliente";
    const caseCtx = `Devedor: ${caseData.debtors?.name || "N/A"} (${debtorFirstName}), Valor: R$${caseData.total_debt || 0}, Estágio: ${caseData.stage}, Score: ${caseData.recovery_score || 50}. Dívidas: ${debtDetails || "sem detalhes"}. CPF: ${caseData.debtors?.document_number || "N/A"}`;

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
          return juliaJson(corsHeaders, 200, juliaEnvelope(
            false,
            "lock_denied_restart",
            JULIA_IA_MESSAGES.lock_denied_restart,
            { note: "lock_denied_restart" },
          ));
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
          negotiation_state: "novo_contato", offer_index: 0, discount_index: 0,
          semantic_loop_count: 0, ready_to_close: false,
          principal_already_disclosed: false, interest_explanation_given: false,
          total_already_disclosed: false, customer_goal: null, last_objection_type: null,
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
            juliaOpError("session_create_failed", {
              reason: "retry_fetch_after_23505",
              pg_code: sessErr?.code ?? null,
              case_id,
              tenant_id,
            });
            if (webhookPhone) await sendWhatsApp(webhookPhone, FALLBACK_MSG_TEMPLATE(debtorFirstName));
            if (convSessionId) await releaseLock(supabase, convSessionId);
            return juliaJson(corsHeaders, 503, juliaEnvelope(
              false,
              "session_create_failed",
              JULIA_IA_MESSAGES.session_create_failed,
              { note: "session_failed" },
            ));
          }
        } else {
          juliaOpError("session_create_failed", {
            reason: "insert_or_non_unique",
            pg_code: sessErr?.code ?? null,
            pg_message: sessErr?.message ?? null,
            case_id,
            tenant_id,
          });
          if (webhookPhone) await sendWhatsApp(webhookPhone, FALLBACK_MSG_TEMPLATE(debtorFirstName));
          if (convSessionId) await releaseLock(supabase, convSessionId);
          return juliaJson(corsHeaders, 503, juliaEnvelope(
            false,
            "session_create_failed",
            JULIA_IA_MESSAGES.session_create_failed,
            { note: "session_failed" },
          ));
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
    const hasPriorMsg = historyMessages.some((entry) => entry.role === "assistant") || (session.total_turns ?? 0) >= 1;

    // ── Handle special message types BEFORE classification ──

    // EMOJI: classify sentiment and adjust message for AI
    let emojiSentiment: string | undefined;
    if (msgType === "emoji") {
      emojiSentiment = classifyEmoji(message);
      console.log(`Emoji sentiment: ${emojiSentiment}`);
    }

    // IMAGE: In payment phases (6+), validate as potential payment proof.
    // In earlier phases, acknowledge and continue normally.
    let paymentProofAnalysis: any = null;
    if (msgType === "image") {
      const currentSessionPhase = convResult?.session?.current_phase || 1;
      if (currentSessionPhase >= 5 && webhookImageUrl) {
        // Phase 5+ (negotiation closing / payment): validate as payment proof
        console.log(`[PAYMENT_PROOF] Image received in phase ${currentSessionPhase} — calling validate-payment-proof`);
        try {
          const validateResp = await fetch(`${SUPABASE_URL}/functions/v1/validate-payment-proof`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
            body: JSON.stringify({
              image_url: webhookImageUrl,
              case_id, debtor_id: caseData.debtor_id, tenant_id,
              expected_amount: caseData.total_debt || undefined,
              expected_receiver: config._nomeLoja || undefined,
            }),
          });
          const validateData = await validateResp.json();
          if (validateData.ok && validateData.data?.analysis) {
            paymentProofAnalysis = validateData.data.analysis;
            const verdict = paymentProofAnalysis.operational_verdict;
            const status = paymentProofAnalysis.payment_status_detected;
            const amount = paymentProofAnalysis.extracted?.amount;
            console.log(`[PAYMENT_PROOF] verdict=${verdict} status=${status} amount=${amount} confidence=${paymentProofAnalysis.confidence}`);
            message = `[comprovante recebido - análise: veredicto=${verdict}, status_pagamento=${status}, valor=${amount || "N/A"}, confiança=${paymentProofAnalysis.confidence}. ${paymentProofAnalysis.summary || ""}. Responda ao cliente com base nesta análise.]`;
          } else {
            console.warn("[PAYMENT_PROOF] Analysis failed, falling back to generic image handling");
            message = "[foto recebida - nao foi possivel analisar automaticamente. Agradecer e informar que sera verificado manualmente.]";
          }
        } catch (vpErr) {
          console.error("[PAYMENT_PROOF] validate-payment-proof call failed:", vpErr);
          message = "[foto recebida - nao foi possivel analisar automaticamente. Agradecer e informar que sera verificado manualmente.]";
        }
      } else if (!message.includes("[foto")) {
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

    // ── DOUBLE MESSAGE: prefix that gets sent BEFORE the main response ──
    let doubleMessagePrefix: string | null = null;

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
    presentationDone = presentationDone || (persistedPhase >= 4 && cpfConfirmed);

    // Propagate new fields to config for system prompt
    config._negotiationState = session.negotiation_state || "novo_contato";
    config._offerIndex = session.offer_index || 0;
    config._discountIndex = session.discount_index ?? 0;
    // v3 fields — propagate from session to config for generateResponse scope
    config._dealAccepted = session.deal_accepted ?? false;
    config._dealValue = session.deal_value ?? null;
    config._lastObjectionType = session.last_objection_type ?? null;
    config._interestLevel = session.interest_level ?? null;
    config._principalAlreadyDisclosed = session.principal_already_disclosed ?? false;
    config._interestExplanationGiven = session.interest_explanation_given ?? false;
    config._customerGoal = session.customer_goal ?? null;
    config._semanticLoopCount = session.semantic_loop_count ?? 0;
    config._readyToClose = session.ready_to_close ?? false;
    config._totalAlreadyDisclosed = session.total_already_disclosed ?? false;
    config._clientParcelas = session.installments_count ?? null;
    config._scheduledDate = session.scheduled_date ?? null;
    config._clientWantsSchedule = session.scheduled_status === "agendado" || false;
    cpfShown = cpfShown || cpfConfirmed || historyMessages.some((entry) => entry.role === "assistant" && didAskCpfConfirmation(entry.content));

    const lastAssistantMessage = [...historyMessages].reverse().find((entry) => entry.role === "assistant")?.content || "";
    const positiveConfirmation = isPositiveConfirmation(message, msgType, emojiSentiment);

    if (persistedPhase >= 5 && !phase5Substep) {
      phase5Substep = inferPhase5Substep(persistedPhase, addressConfirmed, historyMessages);
      console.log(`>>> Bootstrapping phase5_substep to ${phase5Substep}`);
    }

    // DETERMINISTIC Phase 1 → 2 transition:
    // If we're in phase 1 and the debtor sends any positive/identity confirmation,
    // advance to phase 2 immediately — do NOT wait for AI response.
    // Exige pergunta de nome nas últimas 2 mensagens da Júlia (evita avanço com "oi" fora de contexto).
    // "Já paguei" / contestação antes da dívida não conta como confirmação de nome.
    const nameConfirmed = isPhase1IdentityAck(message, positiveConfirmation);
    const lastMsgWasPhase1Question = didAskNameConfirmation(lastAssistantMessage);
    const phase1ConfirmationDetected =
      !JA_PAGUEI_REGEX.test(message) &&
      nameConfirmed &&
      persistedPhase < 2 &&
      (lastMsgWasPhase1Question || recentAssistantAskedName(historyMessages));

    if (phase1ConfirmationDetected) {
      persistedPhase = 2;
      // CRITICAL: only advance to 2, NEVER skip to 3 even if message also contains other info
      console.log(`>>> Phase 1 confirmation detected ("${message}"). Advancing session to phase 2 ONLY.`);
      // Generate social response as double-message prefix (msg1), CPF question becomes msg2
      const SOCIAL_TEMPLATES = [
        "Estou bem, obrigada!",
        "Tudo ótimo por aqui, obrigada!",
        "Que bom, obrigada!",
      ];
      const isSocialGreeting = /tudo bem|bem e voc[eê]|boa tarde|bom dia|boa noite|oi|ol[aá]|t[oô] bem|estou bem/i.test(message);
      if (isSocialGreeting) {
        doubleMessagePrefix = SOCIAL_TEMPLATES[Math.floor(Math.random() * SOCIAL_TEMPLATES.length)];
        console.log(`>>> Double message: prefix="${doubleMessagePrefix}" + CPF question`);
      }
    }

    // Phase 2 → 3: CPF confirmation is now sim/não (client confirms masked CPF)
    // Detect: last Julia message asked CPF AND client responded positively or negatively
    const lastMsgWasCpfQuestion = didAskCpfConfirmation(lastAssistantMessage);
    if (lastMsgWasCpfQuestion && persistedPhase >= 2 && persistedPhase < 3) {
      if (isCpfMaskedDenial(message)) {
        // Client denied CPF → escalate immediately
        console.log(">>> CPF DENIED by client — escalating to operator");
        cpfConfirmed = false;
        identityConfirmed = false;
        // Will be handled by handoff logic below (set needsHandoff)
        classification.intent = "debt_denial";
        classification.handoff_required = true;
        classification.handoff_trigger_id = "CPF_NEGADO";
      } else if (positiveConfirmation || /\b(sim|s|isso|correto|é esse|pode ser|exato|confirmo|certo|ok|é|esse mesmo|pode|meu|é meu)\b/i.test(normalizeForMatch(message))) {
        identityConfirmed = true;
        cpfConfirmed = true;
        persistedPhase = 3;
        console.log(">>> CPF confirmed by client! Advancing to phase 3 BEFORE AI call");
        cpfShown = true;
        // Persist BEFORE GPT call
        await supabase.from("ai_sessions").update({
          cpf_confirmado: true,
          identidade_confirmada: true,
          current_phase: 3,
          negotiation_phase: 3,
          negotiation_state: "identidade_validada",
        }).eq("id", session.id);
        // Double message: msg1 = acknowledgment, msg2 = Phase 3 presentation (GPT generates)
        doubleMessagePrefix = "Ótimo, obrigada pela confirmação!";
        console.log(">>> Double message: prefix=acknowledgment + Phase 3 presentation");
      }
    }

    if (
      !presentationDone &&
      cpfConfirmed &&
      persistedPhase >= 3 &&
      historyMessages.some((entry) => entry.role === "assistant" && didPresentDebt(entry.content))
    ) {
      presentationDone = true;
      persistedPhase = Math.max(persistedPhase, 4);
    }

    // ── Escada de negociação: avançar discountIndex na fase 4 (parcelas são livres) ──
    if (persistedPhase === 4 && !config._dealAccepted) {
      const earlyEmotional = detectEmotionalIntent(message);
      const isValueObjection =
        ["value_contestation", "payment_intent_low"].includes(classification?.intent ?? "") ||
        ["pedido_de_desconto", "susto_com_valor"].includes(earlyEmotional) ||
        narrowPriceObjection(message);

      if (isValueObjection && (config._discountIndex ?? 0) < 3) {
        config._discountIndex = (config._discountIndex ?? 0) + 1;
        await supabase.from("ai_sessions").update({ discount_index: config._discountIndex }).eq("id", session.id);
        console.log(`>>> Escada: discount_index avançou para ${config._discountIndex}`);
      }

      // Detectar número de parcelas escolhido pelo cliente (ex: "5x", "em 7", "quero 10 parcelas")
      const parcelMatch = message.match(/\b(\d{1,2})\s*(?:x|vezes|parcelas?)\b/i) || message.match(/\bem\s+(\d{1,2})\b/i);
      if (parcelMatch) {
        const clientParcelas = parseInt(parcelMatch[1], 10);
        if (clientParcelas >= 1 && clientParcelas <= 10) {
          config._clientParcelas = clientParcelas;
          await supabase.from("ai_sessions").update({ installments_count: clientParcelas }).eq("id", session.id);
          console.log(`>>> Parcelas livres: cliente escolheu ${clientParcelas}x`);
        }
      }

      // Detectar que cliente não tem entrada agora e quer agendar
      const naoTemAgora = /n[aã]o tenho agora|n[aã]o consigo agora|s[oó] (?:no dia|depois|semana|m[eê]s)|agora n[aã]o|n[aã]o d[aá] agora|depois eu pago|quando eu tiver/i;
      if (naoTemAgora.test(message)) {
        config._clientWantsSchedule = true;
        console.log(">>> Cliente quer agendar: não tem entrada agora");
      }

      // Detectar data informada pelo cliente para agendamento (ex: "dia 15", "15/05", "dia 15 de maio")
      const dateMatch = message.match(/(?:dia\s+)?(\d{1,2})(?:\s*[\/\-]\s*(\d{1,2})(?:\s*[\/\-]\s*(\d{2,4}))?)?/i);
      if (config._clientWantsSchedule && dateMatch) {
        const day = parseInt(dateMatch[1], 10);
        const month = dateMatch[2] ? parseInt(dateMatch[2], 10) : new Date().getMonth() + 1;
        const year = dateMatch[3] ? (dateMatch[3].length === 2 ? 2000 + parseInt(dateMatch[3], 10) : parseInt(dateMatch[3], 10)) : new Date().getFullYear();
        let scheduledDate = new Date(year, month - 1, day);
        // Se a data já passou, avançar para o próximo mês
        if (scheduledDate <= new Date()) {
          scheduledDate = new Date(year, month, day);
        }
        const dateStr = scheduledDate.toISOString().split("T")[0];
        config._scheduledDate = dateStr;
        await supabase.from("ai_sessions").update({ scheduled_date: dateStr, scheduled_status: "agendado" }).eq("id", session.id);
        console.log(`>>> Agendamento: cliente marcou para ${dateStr}`);
      }
    }

    // ── Deterministic Phase 5 state machine BEFORE AI ──
    // BUG-IA-02 FIX: update phase5_substep in DB BEFORE calling the model
    // so the system prompt reflects the correct substep
    let dealPolicyBlock: string | null = null;
    if (persistedPhase >= 5) {
      phase5Substep = phase5Substep || PHASE5_SUBSTEPS.ADDRESS;

      // Migrate legacy document substeps to DONE
      if (phase5Substep === PHASE5_SUBSTEPS.DOCUMENT || phase5Substep === PHASE5_SUBSTEPS.DOCUMENT_CONFIRMATION) {
        phase5Substep = PHASE5_SUBSTEPS.DONE;
        console.log(">>> Phase 5: legacy document substep migrated to DONE");
      }

      if (phase5Substep === PHASE5_SUBSTEPS.ADDRESS && positiveConfirmation) {
        addressConfirmed = true;
        phase5Substep = PHASE5_SUBSTEPS.DATA_CONFIRMATION;
        console.log(">>> Phase 5: address confirmed in code. Advancing to aguardando_confirmacao_dados");
        // Persist immediately so the system prompt uses the updated substep
        if (convSessionId) {
          await supabase.from("conversation_sessions").update({
            address_confirmed: true,
            phase5_substep: PHASE5_SUBSTEPS.DATA_CONFIRMATION,
          }).eq("id", convSessionId);
        }
      } else if (phase5Substep === PHASE5_SUBSTEPS.DATA_CONFIRMATION && positiveConfirmation) {
        phase5Substep = PHASE5_SUBSTEPS.VALUES;
        console.log(">>> Phase 5: client data confirmed. Advancing to aguardando_confirmacao_valores");

        // Extract email if client provided one in this message
        const emailMatch = message.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
        if (emailMatch && caseData?.debtor_id) {
          const newEmail = emailMatch[0].toLowerCase();
          await supabase.from("debtors").update({ email: newEmail }).eq("id", caseData.debtor_id);
          console.log(`>>> Phase 5: debtor email updated to ${newEmail}`);
          // Log observation
          await supabase.from("case_interactions").insert({
            tenant_id, case_id,
            channel: "system", emitter_type: "system", emitter_name: "Júlia IA",
            content: `Cliente informou e-mail: ${newEmail}`,
            content_type: "text", interaction_classification: "observation",
          }).catch(() => {});
        }

        if (convSessionId) {
          await supabase.from("conversation_sessions").update({
            phase5_substep: PHASE5_SUBSTEPS.VALUES,
          }).eq("id", convSessionId);
        }
      } else if (phase5Substep === PHASE5_SUBSTEPS.VALUES && positiveConfirmation) {
        // ── VALIDAR ACORDO ANTES DE ACEITAR ──
        const dealOriginal = config._valorPrincipal ?? caseData.total_debt ?? 0;
        const offer5 = buildOffer(
          config._offerIndex ?? 0,
          config._discountIndex ?? 0,
          Number(config._valorComJuros) || Number(caseData.total_debt) || 0,
          Number(dealOriginal),
          false,
          config._clientParcelas || undefined,
        );
        const dealValue = offer5.valor;
        const dealEntrada = offer5.entrada;
        const dealInstallments = offer5.parcelas;

        const dealCheck = validateDeal({
          original_amount: dealOriginal,
          total_amount: dealValue,
          entrada_amount: dealEntrada,
          num_parcelas: dealInstallments,
          valor_parcela: dealEntrada,
          data_primeiro_vencimento: null, // à vista — sem data futura
        });

        if (dealCheck.status === "blocked") {
          // ── ACORDO FORA DA POLICY — NÃO transicionar para DONE ──
          juliaOpWarn("deal_blocked_by_policy", {
            case_id, tenant_id, reasons: dealCheck.reasons,
            deal_value: dealValue, deal_entrada: dealEntrada, original: dealOriginal,
          });

          // Registrar em integration_logs
          sb().from("integration_logs").insert({
            tenant_id,
            source: "ai-agent",
            endpoint: "validateDeal",
            severity: "warn",
            message: `Acordo bloqueado para caso ${case_id}: ${dealCheck.reasons.join("; ")}`.substring(0, 500),
            request_body: JSON.stringify({ dealValue, dealEntrada, dealOriginal, dealInstallments }),
            response_body: JSON.stringify(dealCheck),
          }).catch(() => {});

          // Preparar instrução para o GPT reformular dentro da policy
          const minTotal = Math.ceil(dealOriginal * DEAL_POLICY.MIN_TOTAL_PCT * 100) / 100;
          const minEntrada = Math.ceil(minTotal * DEAL_POLICY.MIN_ENTRADA_PCT * 100) / 100;
          const maxParc = getMaxParcelas(minTotal);
          dealPolicyBlock =
            `[ACORDO FORA DA POLÍTICA COMERCIAL — NÃO ACEITE]\n` +
            `Motivos: ${dealCheck.reasons.join("; ")}\n` +
            `Regras obrigatórias:\n` +
            `- Valor total mínimo: R$ ${minTotal.toFixed(2)} (${(DEAL_POLICY.MIN_TOTAL_PCT * 100).toFixed(0)}% do principal R$ ${dealOriginal.toFixed(2)})\n` +
            `- Entrada mínima: R$ ${minEntrada.toFixed(2)} (${(DEAL_POLICY.MIN_ENTRADA_PCT * 100).toFixed(0)}% do total)\n` +
            `- Máximo de parcelas: ${maxParc}x\n` +
            `Reformule a proposta dentro dessas regras e apresente ao devedor de forma cordial. NÃO confirme o acordo atual.`;

          console.log(">>> Phase 5: deal BLOCKED by validateDeal — staying in VALUES substep");
        } else {
          // ── ACORDO VÁLIDO (approved ou requires_human_review) — transicionar para DONE ──
          if (dealCheck.status === "requires_human_review") {
            juliaOpWarn("deal_requires_review", { case_id, tenant_id, reasons: dealCheck.reasons });
          }

          phase5Substep = PHASE5_SUBSTEPS.DONE;
          console.log(">>> Phase 5: values confirmed in code. Advancing directly to concluido (document step removed)");
          // Persist immediately
          if (convSessionId) {
            await supabase.from("conversation_sessions").update({
              phase5_substep: PHASE5_SUBSTEPS.DONE,
            }).eq("id", convSessionId);
          }

          // Persistir acordo em ai_sessions
          await supabase.from("ai_sessions").update({
            deal_accepted: true,
            deal_value: dealValue,
            deal_entrada: dealEntrada,
            deal_installments: dealInstallments,
          }).eq("id", session.id);

          juliaOpInfo("deal_accepted", { case_id, tenant_id, deal_value: dealValue, deal_entrada: dealEntrada });

          // Chamar generate-payment para criar cobrança PIX
          try {
            const payResp = await fetch(`${SUPABASE_URL}/functions/v1/generate-payment`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
              body: JSON.stringify({
                caso_id: case_id,
                tenant_id,
                tipo_acordo: "avista",
                valor_total: dealValue,
                valor_entrada: dealEntrada,
                numero_parcelas: 1,
                valor_parcela: dealEntrada,
              }),
            });
            const payData = await payResp.json();
            if (payResp.ok && payData.payment_ids?.length) {
              juliaOpInfo("payment_generated", { case_id, payment_ids: payData.payment_ids });
              // Enviar link PIX via WhatsApp
              try {
                await fetch(`${SUPABASE_URL}/functions/v1/send-payment-link`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
                  body: JSON.stringify({ payment_id: payData.payment_ids[0], tenant_id }),
                });
                juliaOpInfo("payment_link_sent", { case_id, payment_id: payData.payment_ids[0] });
              } catch (sendErr) {
                juliaOpError("payment_link_send_failed", { case_id, error: sendErr instanceof Error ? sendErr.message : String(sendErr) });
              }
            } else {
              juliaOpWarn("payment_generation_failed", { case_id, status: payResp.status, body: JSON.stringify(payData).substring(0, 200) });
            }
          } catch (payErr) {
            juliaOpError("payment_orchestration_error", { case_id, error: payErr instanceof Error ? payErr.message : String(payErr) });
          }

          // ── ORQUESTRAÇÃO PÓS-ACORDO — gerar confissão de dívida ──
          fireGenerateAgreement(
            case_id,
            tenant_id,
            buildDadosAcordoForGenerateAgreement(dealValue, dealEntrada, dealInstallments),
          );

          // ── NOTIFICAR OPERADOR COM DADOS COMPLETOS DO ACORDO ──
          try {
            const debtorD = caseData?.debtors;
            const cpfFull = formatCpfFull(debtorD?.document_number);
            const addrFull = [
              debtorD?.address_street,
              debtorD?.address_number,
              debtorD?.address_district,
              debtorD?.address_city,
              debtorD?.address_state,
              debtorD?.address_zip ? "CEP " + debtorD.address_zip : null,
            ].filter(Boolean).join(", ") || "não cadastrado";

            const operatorMsg =
              "✅ *ACORDO FECHADO — REVISAR E ASSINAR*\n\n" +
              "*Devedor:* " + (debtorD?.name || "N/A") + "\n" +
              "*CPF:* " + cpfFull + "\n" +
              "*Telefone:* " + (webhookPhone || debtorD?.phone_primary || "N/A") + "\n" +
              "*Endereço:* " + addrFull + "\n\n" +
              "*Valor total:* R$ " + dealValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) + "\n" +
              "*Entrada PIX:* R$ " + dealEntrada.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) + "\n" +
              "*Parcelas:* " + dealInstallments + "x\n\n" +
              "*Caso ID:* " + case_id + "\n" +
              "O acordo foi gerado e enviado para assinatura via ZapSign.";

            await createEscalationNotification(
              supabase, tenant_id, case_id,
              debtorD?.name || "Devedor",
              dealValue,
              "ACORDO_FECHADO",
              caseData.assigned_to,
              operatorMsg,
            );

            sb.from("integration_logs").insert({
              tenant_id,
              source: "ai-agent",
              endpoint: "acordo-fechado",
              severity: "info",
              message: ("Acordo fechado: " + (debtorD?.name || "") + " | R$ " + dealValue + " | Entrada R$ " + dealEntrada).substring(0, 500),
              request_body: JSON.stringify({ case_id, deal_value: dealValue, deal_entrada: dealEntrada, deal_installments: dealInstallments }),
            }).then(() => {}).catch(() => {});
          } catch (notifyErr) {
            console.error("Operator notification error (non-blocking):", notifyErr);
          }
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

    // Compute negotiation_state from phase + flags
    const computedNegotiationState = (() => {
      if (persistedPhase <= 1) return identityConfirmed ? "contato_confirmado" : "novo_contato";
      if (persistedPhase === 2) return cpfConfirmed ? "identidade_validada" : "identidade_validando";
      if (persistedPhase === 3) return presentationDone ? "divida_reconhecida" : "divida_apresentada";
      if (persistedPhase === 4) {
        const oi = session.offer_index || 0;
        if (oi === 0) return "negociacao_em_andamento";
        return `oferta_${oi}`;
      }
      if (persistedPhase >= 5) return addressConfirmed ? "formalizacao_valores" : "formalizacao_endereco";
      return "novo_contato";
    })();

    await supabase.from("ai_sessions").update({
      current_phase: persistedPhase,
      negotiation_phase: persistedPhase,
      identidade_confirmada: identityConfirmed,
      cpf_confirmado: cpfConfirmed,
      negotiation_state: computedNegotiationState,
    }).eq("id", session.id);

    console.log(`Identity confirmed: ${identityConfirmed}, CPF confirmed: ${cpfConfirmed}, Persisted phase: ${persistedPhase}, Presentation done: ${presentationDone}, State: ${computedNegotiationState}`);

    const lastJuliaMsg = [...historyMessages].reverse().find(e => e.role === "assistant")?.content || "";
    const wasProposalCtx = didOfferProposal(lastJuliaMsg);

    // ── SAFETY NET: proposta explícita + confirmação curta → aceite (evita handoff indevido) ──
    if (wasProposalCtx && positiveConfirmation) {
      classification.handoff_required = false;
      classification.handoff_trigger_id = null;
      classification.intent = "acceptance";
      classification.sentiment = "positive";
      console.log("SAFETY: Client confirmed after explicit proposal — forcing acceptance, blocking any handoff");
    }

    // ── CONTESTAÇÃO / JÁ PAGUEI / PEDIDO DE DOCUMENTO — force debt_denial intent ──
    const CONTESTA_DIVIDA = /n[aã]o reconhe[cç]|n[aã]o [eé] minha|j[aá]\s*(paguei|quitei|acertei|pago|paga)|pagamento\s*(j[aá]|feito)|paguei\s*ess[ae]|[eé] um erro|nunca comprei|n[aã]o fiz|n[aã]o devo|ver.*document|ver.*comprovante|gostaria de ver|me mand[ae].*comprovante|nota fiscal|boleto original|de onde veio/i;
    if (CONTESTA_DIVIDA.test(message) && persistedPhase >= 3) {
      console.log(`[CONTESTACAO] Detected: "${message.substring(0, 60)}" — forcing debt_denial + handoff`);
      classification.intent = "debt_denial";
      classification.sentiment = "neutral";
      classification.handoff_required = true;
      classification.handoff_trigger_id = "CONTESTACAO_DIVIDA";
    }

    const contestacaoPreDivida =
      JA_PAGUEI_REGEX.test(message) ||
      /n[aã]o reconhe[cç]o|n[aã]o devo|nunca comprei|n[aã]o [eé] minha d[ií]vida/i.test(message);
    if (contestacaoPreDivida && persistedPhase < 3) {
      classification.intent = "debt_denial";
      classification.sentiment = "neutral";
      classification.handoff_required = true;
      classification.handoff_trigger_id = "CONTESTACAO_PRE_DIVIDA";
      console.log(`[CONTESTACAO_PRE] phase=${persistedPhase} — forcing debt_denial + handoff`);
    }

    // ── Portão Fase 4: não promover fechamento sem contexto de oferta explícita ──
    if (persistedPhase === 4 && presentationDone) {
      if (
        !closingIntentAllowed(
          classification.intent,
          message,
          positiveConfirmation,
          wasProposalCtx,
        )
      ) {
        // ETAPA 5: log canônico do bloqueio (mantém closing_intent_downgraded por compat)
        juliaOpInfo(JULIA_EVENTS.closing_gate_blocked, {
          case_id, tenant_id, phase: persistedPhase,
          intent_from: classification.intent,
          last_offer_context: wasProposalCtx,
          positive_confirmation: positiveConfirmation,
        });
        if (classification.intent === "acceptance" || classification.intent === "payment_intent_high") {
          juliaOpInfo("closing_intent_downgraded", { case_id, from: classification.intent, preview: message.substring(0, 80) });
          classification.intent = "negotiation_request";
          if (!classification.sentiment) classification.sentiment = "neutral";
        }
      }
    }

    // ── Fase para o modelo: depois dos overrides (alinha prompt × persistência do turno) ──
    let phase = getNegotiationPhase(turn, hasPriorMsg, classification, identityConfirmed, persistedPhase, presentationDone);

    if (phase.phase === 5 && !phase5Substep) {
      phase5Substep = addressConfirmed ? PHASE5_SUBSTEPS.VALUES : PHASE5_SUBSTEPS.ADDRESS;
      if (convSessionId) {
        await supabase.from("conversation_sessions").update({
          current_phase: 5,
          address_confirmed: addressConfirmed,
          phase5_substep: phase5Substep,
        }).eq("id", convSessionId);
      }
      // ETAPA 5: marca a transição efetiva 4→5 / entrada na Fase 5
      juliaOpInfo(JULIA_EVENTS.phase_transition_decision, {
        case_id, tenant_id,
        from: persistedPhase, to: 5,
        phase5_substep: phase5Substep,
        reason: "phase_5_entered",
      });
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

    // ── MODEL ROUTER — select MINI / PREMIUM / HUMANO ──
    const routerResult = routeModel({
      phase: phase.phase,
      intent: classification.intent,
      confidence: classification.confidence_score,
      turnsWithoutProgress: session.turns_without_progress || 0,
    });
    console.log(`[MODEL_ROUTER] tier=${routerResult.tier} reason="${routerResult.reason}" model=${routerResult.model} phase=${phase.phase} intent=${classification.intent}`);

    // If router says HUMANO, force handoff
    if (routerResult.tier === "humano" && !needsHandoff) {
      needsHandoff = true;
      trigger = `MODEL_ROUTER_${routerResult.reason}`;
      console.log(`[MODEL_ROUTER] Forcing handoff: ${trigger}`);
    }

    const canTreatAsPromise = presentationDone || persistedPhase >= 4 || phase.phase >= 4;
    const isPromise = canTreatAsPromise && ["payment_intent_high", "acceptance", "promise_to_pay"].includes(classification.intent);

    // ── Create action record (with model tier) ──
    const { data: action } = await supabase.from("ai_agent_actions").insert({
      tenant_id, session_id: session.id, case_id,
      function_executed: needsHandoff ? "escalate_to_human" : isPromise ? "confirm_promise" : classification.suggested_response_path,
      turn_number: turn, inbound_message: message, channel: channel || "whatsapp",
      confidence_score: classification.confidence_score,
      handoff_required: needsHandoff, handoff_trigger_id: trigger,
      limits_checked: { max_turns: config.max_turns_per_session || 10, phase: phase.phase },
      policy_applied: { max_discount_upfront: config.max_discount_upfront || 20, max_installments: config.max_installments || 12 },
      guardrails_checked: { model_tier: routerResult.tier, model_tier_reason: routerResult.reason, model: routerResult.model },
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
        classification_model: routerResult.model || MODEL_MINI,
      });
    }

    // ── HANDOFF ──
    if (needsHandoff) {
      let escalationMsg: string;
      let caseStageOnHandoff: string | null = "escalado_humano";
      if (trigger === "PEDIDO_HUMANO") {
        escalationMsg = `Claro, ${debtorFirstName}! Vou te passar pra um dos nossos atendentes agora. Em breve alguém entra em contato.`;
      } else if (trigger === "RISCO_JURIDICO") {
        escalationMsg = `Compreendo, ${debtorFirstName}. Você tem todo o direito. Vou encaminhar seu caso para nossa equipe. Nossa proposta continua aberta.`;
        caseStageOnHandoff = "escalado_supervisor";
      } else if (trigger === "ABUSO_VERBAL") {
        escalationMsg = `${debtorFirstName}, preciso que a conversa seja respeitosa pra poder te ajudar. Vou encaminhar pra outro atendente.`;
      } else if (trigger === "CONTESTACAO_DIVIDA" || trigger === "PEDIDO_DOCUMENTO") {
        escalationMsg = `Entendo, ${debtorFirstName}. Vou verificar com nossa equipe e retorno em breve com mais informações. Aguarde, por favor.`;
        caseStageOnHandoff = "contestacao";
      } else if (trigger === "CPF_NEGADO") {
        escalationMsg = `Entendo. Vou encaminhar para um atendente que pode verificar melhor. Em breve entram em contato.`;
      } else {
        escalationMsg = `${debtorFirstName}, vou encaminhar pra um atendente que pode te ajudar melhor com isso. Em breve entram em contato.`;
      }

      // Update case stage for supervisor visibility
      if (caseStageOnHandoff) {
        await supabase.from("collection_cases").update({ stage: caseStageOnHandoff }).eq("id", case_id);
      }

      const handoffPhone = webhookPhone || (caseData?.debtors?.phone_primary ? sanitizePhone(caseData.debtors.phone_primary) : null);
      let handoffWhatsappOk = false;
      if (handoffPhone) {
        juliaOpInfo("handoff_whatsapp_attempt", {
          case_id,
          tenant_id,
          trigger,
          source: webhookPhone ? "webhook" : "debtor_primary",
          phone_suffix: handoffPhone.slice(-4),
        });
        handoffWhatsappOk = await sendWhatsApp(handoffPhone, escalationMsg);
        if (handoffWhatsappOk) juliaOpInfo("handoff_whatsapp_ok", { case_id, tenant_id, trigger });
        else juliaOpError("handoff_whatsapp_failed", { case_id, tenant_id, trigger });
      } else if (message === "__SYSTEM_INITIATE__") {
        juliaOpWarn("handoff_no_phone", { case_id, tenant_id, trigger, debtor_id: caseData.debtor_id });
      }

      await supabase.from("case_interactions").insert({
        tenant_id, case_id, channel: channel || "whatsapp",
        emitter_type: "ai", emitter_name: "Julia", content: escalationMsg,
        content_type: "text",
        delivery_status: handoffPhone && handoffWhatsappOk ? "sent" : "failed",
        interaction_classification: "escalation",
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

      const handoffBody: Record<string, unknown> = {
        handoff: true, trigger, message: escalationMsg, phase: phase.phase,
      };
      if (message === "__SYSTEM_INITIATE__") {
        handoffBody.dispatch_ok = !!(handoffPhone && handoffWhatsappOk);
        handoffBody.correlation_id = correlationId;
      }
      return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, undefined, handoffBody));
    }

    // ══════════════════════════════════════════════════════════════
    // JULIA INTELLIGENCE LAYER — structured understanding + consultation
    // ══════════════════════════════════════════════════════════════
    let understanding: ReturnType<typeof buildUnderstanding> | null = null;
    let shortMemory: ReturnType<typeof buildShortTermMemory>;
    let aiConsultResult: AiConsultResult | null = null;
    let juliaFallbackUsed = false;

    try {
      understanding = buildUnderstanding(message, classification as any, {
        lastQuestion: [...historyMessages].reverse().find(e => e.role === "assistant" && e.content.includes("?"))?.content,
        currentPhase: phase.phase,
        identityConfirmed,
        presentationDone,
        lastPaymentOffer: undefined,
      });
    } catch (understandErr) {
      console.error("[Julia Intelligence] buildUnderstanding CRASHED:", understandErr instanceof Error ? understandErr.message : understandErr);
    }

    try {
      shortMemory = buildShortTermMemory(historyMessages, classification as any);
    } catch (memErr) {
      console.error("[Julia Intelligence] buildShortTermMemory CRASHED:", memErr instanceof Error ? memErr.message : memErr);
      shortMemory = { flags: { jaPagou: false, pediuHumano: false, contestouDivida: false, aceitouProposta: false, informouDesemprego: false, informouDoenca: false }, ultimaOferta: null, dataPrometida: null, parcelasPedidas: null, ultimaPergunta: "", ultimaIntencao: "unclear", explicitRefusals: [], resumo: "" };
    }

    let consultDecision: ReturnType<typeof shouldConsultAiAgent> = { shouldConsult: false, reasons: [], priority: "low" as const };
    try {
      consultDecision = shouldConsultAiAgent(understanding ?? { normalizedText: message, intent: "unclear", confidence: 50, sentiment: "neutral", entities: { monetaryValue: null, dateReference: null, installments: null }, missingSlots: [], ambiguityFlags: [], candidateIntents: [], needsAiReview: false }, shortMemory, {
        currentPhase: phase.phase,
        turn,
        alreadyConsultedAi: false,
      });
    } catch (consultDecErr) {
      console.error("[Julia Intelligence] shouldConsultAiAgent CRASHED:", consultDecErr instanceof Error ? consultDecErr.message : consultDecErr);
    }

    if (consultDecision.shouldConsult) {
      console.log(`[Julia Intelligence] Consulting AI: reasons=${consultDecision.reasons.join(',')}, priority=${consultDecision.priority}`);

      aiConsultResult = await consultAiAgentBeforeReply(
        understanding ?? { normalizedText: message, intent: "unclear", confidence: 50, sentiment: "neutral", entities: { monetaryValue: null, dateReference: null, installments: null }, missingSlots: [], ambiguityFlags: [], candidateIntents: [], needsAiReview: false },
        shortMemory, consultDecision,
        { caseContext: caseCtx, history, currentPhase: phase.phase, firstName: debtorFirstName, rawMessage: message },
        OPENAI_API_KEY,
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
            ambiguityFlags: understanding?.ambiguityFlags ?? [],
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
          ambiguityFlags: understanding?.ambiguityFlags ?? [],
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

    // Inject deal policy block if validateDeal blocked the transition
    if (dealPolicyBlock) {
      effectiveMessage = `${dealPolicyBlock}\n\nMensagem do cliente: ${effectiveMessage}`;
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

    const debtorPhone = caseData.debtors?.phone_primary || phone || "";
    const debtorEmail = caseData.debtors?.email || "";
    const sessState = { identityConfirmed, persistedPhase, presentationDone, cpfConfirmed, cpfShown, lastMessages, debtorAddress, addressConfirmed, phase5Substep, debtorPhone, debtorEmail };

    // ── ETAPA 1: resposta determinística para perguntas sobre parcelas ──
    // Se em Fase 4 ativa (sem deal aceito) e o cliente pergunta valores
    // ("quanto fica as parcelas?", "em 10x?"), responder com NÚMEROS antes
    // de qualquer CTA — bypass do LLM. Reutiliza buildOffer/DEAL_POLICY.
    let installmentAnswer: string | null = null;
    if (persistedPhase === 4 && !config._dealAccepted) {
      const installmentQ = detectInstallmentQuestion(message);
      if (installmentQ) {
        // ETAPA 5: registra a detecção (independe de termos dados ou não)
        juliaOpInfo(JULIA_EVENTS.installment_question_detected, {
          case_id, tenant_id, phase: persistedPhase,
          kind: installmentQ.kind,
          n: installmentQ.kind === "specific" ? installmentQ.n : null,
        });
        const valorTotalInst = Number(config._valorComJuros) || 0;
        const valorPrincipalInst = Number(config._valorPrincipal) || 0;
        if (valorTotalInst > 0 && valorPrincipalInst > 0) {
          const reducedEntryInst = /n[aã]o tenho|n[aã]o consigo|muito alto|t[aá] dif[ií]cil|entrada.*(alta|cara|pesad)/i.test(message);
          installmentAnswer = buildInstallmentAnswer({
            valorTotal: valorTotalInst,
            valorPrincipal: valorPrincipalInst,
            discountIndex: config._discountIndex ?? 0,
            reducedEntry: reducedEntryInst,
            question: installmentQ,
          });
          if (installmentAnswer) {
            juliaOpInfo(JULIA_EVENTS.installment_simulation_generated, {
              case_id, tenant_id, phase: persistedPhase,
              kind: installmentQ.kind,
              n: installmentQ.kind === "specific" ? installmentQ.n : null,
              source: "etapa1",
            });
          } else {
            juliaOpWarn(JULIA_EVENTS.installment_answer_missing_value, {
              case_id, tenant_id, phase: persistedPhase,
              reason: "build_returned_null",
            });
          }
        } else {
          juliaOpWarn(JULIA_EVENTS.installment_answer_missing_value, {
            case_id, tenant_id, phase: persistedPhase,
            reason: `missing_values total=${valorTotalInst} principal=${valorPrincipalInst}`,
          });
        }
      }
    }

    let finalResponse: string;

    if (installmentAnswer) {
      finalResponse = installmentAnswer;
    } else if (juliaFallbackUsed && !needsHandoff) {
      // Use safe fallback response directly
      const fallback = getSafeFallback(shortMemory, {
        currentPhase: phase.phase,
        firstName: debtorFirstName,
        ambiguityFlags: understanding?.ambiguityFlags ?? [],
      });
      finalResponse = fallback.response;
      console.log(`[Julia Intelligence] Fallback response used: "${finalResponse.substring(0, 80)}"`);
    } else {
      try {
        console.log(`[Julia] Calling generateResponse: phase=${phase.phase}, turn=${turn}, tier=${routerResult?.tier}, negotiationState=${config._negotiationState}, offerIndex=${config._offerIndex}`);
        const aiResponse = await generateResponse(
          config, caseCtx, history, classification, phase, turn,
          debtorFirstName, hasPriorMsg, msgType, emojiSentiment, effectiveMessage,
          caseData.debtors?.name, caseData.debtors?.document_number,
          sessState, historyMessages, debtorMemory, routerResult,
        );
        finalResponse = validateResponse(aiResponse) ? aiResponse : FALLBACK_MSG_TEMPLATE(debtorFirstName);
      } catch (genErr) {
        const msg = genErr instanceof Error ? `${genErr.name}: ${genErr.message}` : String(genErr);
        console.error(`[Julia] generateResponse CRASHED: ${msg}`);
        console.error(`[Julia] Stack:`, genErr instanceof Error ? genErr.stack : "no stack");
        juliaOpError("generate_response_crash", { correlation_id: correlationId, error: msg, phase: phase.phase, turn });
        finalResponse = FALLBACK_MSG_TEMPLATE(debtorFirstName);
      }
    }

    // ── ETAPA 3: trava semântica anti-loop ──
    // Se o cliente pediu valor e a resposta proposta é CTA cego ("Quantas parcelas?")
    // sem trazer R$, e a última fala da Júlia também não trouxe R$, substituímos
    // pela resposta determinística do simulador (reutiliza buildOffer).
    // Só corre se a ETAPA 1 não tiver disparado.
    if (!installmentAnswer && persistedPhase === 4 && !config._dealAccepted) {
      const lastJuliaMsg =
        [...historyMessages].reverse().find((m) => m.role === "assistant")?.content ?? null;
      const stuck = detectStuckRecondution({
        userMessage: message,
        proposedResponse: finalResponse,
        lastAssistantMessage: lastJuliaMsg,
      });
      if (stuck) {
        const valorTotalAL = Number(config._valorComJuros) || 0;
        const valorPrincipalAL = Number(config._valorPrincipal) || 0;
        if (valorTotalAL > 0 && valorPrincipalAL > 0) {
          const reducedAL = /n[aã]o tenho|n[aã]o consigo|muito alto|t[aá] dif[ií]cil|entrada.*(alta|cara|pesad)/i.test(message);
          const rescue = buildInstallmentAnswer({
            valorTotal: valorTotalAL,
            valorPrincipal: valorPrincipalAL,
            discountIndex: config._discountIndex ?? 0,
            reducedEntry: reducedAL,
            // Tratamos como pergunta aberta — devolve tabela com opções
            question: { kind: "open" },
          });
          if (rescue) {
            juliaOpInfo(JULIA_EVENTS.repeat_question_blocked, {
              case_id, tenant_id, phase: persistedPhase,
              blocked: true, reason: "stuck_recondution",
            });
            juliaOpInfo(JULIA_EVENTS.installment_simulation_generated, {
              case_id, tenant_id, phase: persistedPhase,
              kind: "open", source: "etapa3_rescue",
            });
            finalResponse = rescue;
            installmentAnswer = rescue; // marca para os gates seguintes pularem regen
          }
        }
      }
    }

    // Check for repetition using memory
    // ETAPA 1: resposta determinística de parcela traz dados novos por construção,
    // portanto nunca é repetição — pular o gate.
    if (!installmentAnswer && wouldRepeatQuestion(finalResponse, shortMemory, historyMessages)) {
      console.log("[Julia Intelligence] Repetition detected — regenerating");
      const regenResponse = await generateResponse(
        config, caseCtx, history, classification, phase, turn,
        debtorFirstName, hasPriorMsg, msgType, emojiSentiment,
        `[IMPORTANTE: Sua última resposta repetiria uma pergunta já feita. A última pergunta foi: "${shortMemory.ultimaPergunta}". Faça uma pergunta DIFERENTE ou avance a conversa. Mensagem do cliente: ${message}]`,
        caseData.debtors?.name, caseData.debtors?.document_number,
        sessState, historyMessages, debtorMemory,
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
          sessState, historyMessages, debtorMemory,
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
    const clientWantsToPay = ["payment_intent_high", "payment_intent_medium", "negotiation_request"].includes(classification.intent);
    if (phase.phase <= 3 && !presentationDone && didOfferProposal(finalResponse) && !clientWantsToPay) {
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

    // VALIDATION 8b — Phase 1 first message must include identity question (FIRST NAME only)
    if (phase.phase === 1 && !hasPriorMsg) {
      const hasIdentityQuestion = /nesse contato falo com|falo com o|falo com a/i.test(finalResponse);
      if (!hasIdentityQuestion) {
        const original = finalResponse;
        finalResponse = `${getGreeting()}, tudo bem? Nesse contato falo com o ${debtorFirstName}?`;
        detectedErrors.push({ tipo: "ERRO_FASE1_SEM_IDENTIDADE", original, corrigida: finalResponse, autocorrigido: true, requer_humano: false });
        console.log("VALIDATION: Phase 1 missing identity question — forced template");
      }
    }

    // VALIDATION 8 — Phase-skip prevention: CPF question in phase 1 first message
    if (phase.phase === 1 && !hasPriorMsg && didAskCpfConfirmation(finalResponse)) {
      const original = finalResponse;
      finalResponse = `${getGreeting()}, tudo bem? Nesse contato falo com o ${debtorFirstName}?`;
      detectedErrors.push({ tipo: "ERRO_PULO_FASE", original, corrigida: finalResponse, autocorrigido: true, requer_humano: false });
      console.log("VALIDATION: Phase-skip BLOCKED — CPF in phase 1");
    }

    // VALIDATION 9 — Phase 2: response MUST ask for CPF if not yet confirmed
    if (phase.phase === 2 && !cpfConfirmed && !didAskCpfConfirmation(finalResponse)) {
      const original = finalResponse;
      const cpfMask = cpfForConfirmation(caseData.debtors?.document_number);
      finalResponse = `Por segurança, o CPF cadastrado é ${cpfMask}. Está correto?`;
      detectedErrors.push({ tipo: "ERRO_FASE2_SEM_CPF", original, corrigida: finalResponse, autocorrigido: true, requer_humano: false });
      console.log("VALIDATION: Phase 2 missing CPF question — forced masked CPF template");
    }

    // VALIDATION 10 — Phases 1-2: NEVER mention debt, pendência, dívida, cobrança before CPF confirmed
    if (phase.phase <= 2 && !cpfConfirmed) {
      const EARLY_DEBT_MENTION = /d[ií]vida|pend[eê]ncia|cobran[çc]a|d[eé]bito|valor.*atraso|escritório.*advocacia|t[ií]tulos.*atraso|carteira/i;
      if (EARLY_DEBT_MENTION.test(finalResponse)) {
        const original = finalResponse;
        if (phase.phase === 1 && !hasPriorMsg) {
          finalResponse = `${getGreeting()}, tudo bem? Nesse contato falo com o ${debtorFirstName}?`;
        } else {
          const cpfMask = cpfForConfirmation(caseData.debtors?.document_number);
          finalResponse = `Por segurança, o CPF cadastrado é ${cpfMask}. Está correto?`;
        }
        detectedErrors.push({ tipo: "ERRO_DIVIDA_ANTES_CPF", original, corrigida: finalResponse, autocorrigido: true, requer_humano: false });
        console.log("VALIDATION: Debt/pendência mentioned before CPF confirmation — blocked");
      }
    }

    // VALIDATION 11 — Phase 3: response MUST contain value and date (proactive presentation)
    if (phase.phase === 3 && cpfConfirmed && !didPresentDebt(finalResponse)) {
      const original = finalResponse;
      const identityStr = ((config.base_prompt || "") as string).trim() || `Sou da equipe responsável pela carteira ${config._nomeLoja || "nossa carteira"}`;
      let valorFinal = Number(config._valorComJuros);
      if (!valorFinal || valorFinal <= 0) {
        // Fallback: re-query debts directly
        const { data: debtsData } = await supabase
          .from("debts")
          .select("total_amount")
          .eq("debtor_id", caseData.debtor_id)
          .is("deleted_at", null)
          .not("status", "in", "(paga,cancelada,prescrita)");
        valorFinal = (debtsData || []).reduce((s: number, d: any) => s + Number(d.total_amount), 0);
      }
      const fmtVal = valorFinal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const dataFmt = config._dataVencimento || "não informada";
      finalResponse = `Me chamo Júlia. ${identityStr}. Estou entrando em contato a respeito de uma pendência em seu CPF da data ${dataFmt} no valor de R$ ${fmtVal}. Podemos conversar sobre como regularizar isso?`;
      detectedErrors.push({ tipo: "ERRO_FASE3_SEM_VALOR", original, corrigida: finalResponse, autocorrigido: true, requer_humano: false });
      console.log("VALIDATION 11: Phase 3 forced template — identity + R$" + fmtVal + " + date " + dataFmt);
    }

    // VALIDATION 12 — Phases 4+: every response must have proposal with real values
    // Uses persistedPhase (DB truth), not phase.phase (which may lag behind)
    if (persistedPhase === 4 && !config._dealAccepted) {
      const valorTotal = Number(config._valorComJuros) || 0;
      const valorPrincipal = Number(config._valorPrincipal) || 0;
      const minimo = Math.round(valorPrincipal * 1.35 * 100) / 100;
      const fmtN = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const reducedEntry = /n[aã]o tenho|n[aã]o consigo|muito alto|t[aá] dif[ií]cil|entrada.*(alta|cara|pesad)/i.test(message);
      const clientParcelas = config._clientParcelas || undefined;
      const offer = buildOffer(config._offerIndex ?? 0, config._discountIndex ?? 0, valorTotal, valorPrincipal, reducedEntry, clientParcelas);
      const discountMsg = config._discountIndex === 1
        ? "Consegui quebrar um pouco dos juros para você. "
        : config._discountIndex === 2
        ? "Conversei com o supervisor e consegui mais um desconto. "
        : config._discountIndex === 3
        ? "Consegui uma oferta especial para você limpar o nome. "
        : "";

      // Se cliente já escolheu parcelas → template de confirmação
      // Se cliente quer agendar e informou data → template de agendamento
      // Senão → template inicial perguntando quantas parcelas
      let proposalTemplate: string;
      if (config._scheduledDate) {
        const dtParts = config._scheduledDate.split("-");
        const dtFmt = `${dtParts[2]}/${dtParts[1]}/${dtParts[0]}`;
        proposalTemplate = `Combinado! No dia ${dtFmt} às 9h entro em contato para finalizarmos o seu acordo. Qualquer dúvida estou aqui!`;
      } else if (config._clientWantsSchedule) {
        proposalTemplate = `Entendo. Para qual data você consegue o valor da entrada?`;
      } else if (clientParcelas) {
        proposalTemplate = `${discountMsg}Então ficamos com entrada de R$ ${fmtN(offer.entrada)} + ${offer.parcelas}x de R$ ${fmtN(offer.valorParcela)}. Posso gerar o PIX da entrada agora?`;
      } else if (reducedEntry) {
        proposalTemplate = `${discountMsg}Sem problema, consigo reduzir a entrada para R$ ${fmtN(offer.entrada)}. Quantas parcelas ficam boas para você?`;
      } else {
        proposalTemplate = `${discountMsg}Para regularizar e dar baixa no SPC/Serasa e na loja, precisa de uma entrada de R$ ${fmtN(offer.entrada)} via PIX. O restante consigo parcelar em até 10x. Quantas parcelas ficam boas para você?`;
      }

      // 12a — Must have "entrada de R$" or scheduling/confirmation content
      const HAS_FULL_PROPOSAL = /entrada de R\$\s*[\d.,]+|Quantas parcelas|Posso gerar o PIX|Combinado.*entro em contato|Para qual data/i;
      const PASSIVE = /qual.*op[çc][aã]o|prefere discutir|qual valor.*parcela|valor.*mente|gostaria de pagar|como.*prefer[ei]|forma de regular|forma.*pagamento|qual.*forma.*pag|transfer[eê]ncia banc|cart[aã]o de cr[eé]dito|boleto ou cart|parcelamento ou.*vista|[àa] vista ou parcel|condi[çc][aã]o especial dispon|calcular.*valor|apresentar as op/i;

      if (PASSIVE.test(finalResponse) || !HAS_FULL_PROPOSAL.test(finalResponse)) {
        const original = finalResponse;
        finalResponse = proposalTemplate;
        detectedErrors.push({ tipo: "ERRO_FASE4_SEM_PROPOSTA", original, corrigida: finalResponse, autocorrigido: true, requer_humano: false });
        console.log("V12a: blocked. persistedPhase:", persistedPhase, "phase.phase:", phase.phase, "Original:", original.substring(0, 120));
      }

      // 12c — Block accepting value below minimum
      if (minimo > 0) {
        const valueMatches = [...finalResponse.matchAll(/R\$\s*([\d.,]+)/gi)];
        for (const m of valueMatches) {
          const valor = parseFloat(m[1].replace(/\./g, "").replace(",", "."));
          if (valor > 0 && valor < minimo && valor > 50 && !/entrada/i.test(finalResponse.substring(0, finalResponse.indexOf(m[0])))) {
            const original = finalResponse;
            finalResponse = `Infelizmente não consigo autorizar esse valor. A menor condição disponível é: ${proposalTemplate}`;
            detectedErrors.push({ tipo: "ERRO_FASE4_ABAIXO_MINIMO", original, corrigida: finalResponse, autocorrigido: true, requer_humano: true });
            console.log("V12c: blocked R$", valor, "< min R$", minimo);
            break;
          }
        }
      }
    }

    // ── Agendamento Google Calendar: se cliente informou data de retorno ──
    if (config._scheduledDate && persistedPhase === 4) {
      try {
        const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
        const INTERNAL_SECRET = Deno.env.get("INTERNAL_EDGE_SECRET") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
        const debtorName = caseData.debtors?.name || debtorFirstName;
        const valorEntrada = buildOffer(0, config._discountIndex ?? 0, Number(config._valorComJuros) || 0, Number(config._valorPrincipal) || 0).entrada;

        const calResp = await fetch(`${SUPABASE_URL}/functions/v1/google-calendar`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${INTERNAL_SECRET}`,
          },
          body: JSON.stringify({
            action: "create_event",
            tenant_id,
            debtor_name: debtorName,
            debt_value: valorEntrada,
            promised_date: config._scheduledDate,
            case_id,
            debt_details: `Entrada: R$ ${valorEntrada}\nParcelas escolhidas: ${config._clientParcelas || "a definir"}\nValor total: R$ ${config._valorComJuros}\nCPF: ${caseData.debtors?.cpf || "N/A"}`,
          }),
        });
        const calResult = await calResp.json();
        console.log(`>>> Google Calendar: evento criado`, calResult);

        // Encerrar sessão como agendado
        await supabase.from("ai_sessions").update({
          status: "scheduled",
          scheduled_status: "agendado",
          ended_at: new Date().toISOString(),
        }).eq("id", session.id);
        console.log(`>>> Sessão encerrada como agendada para ${config._scheduledDate}`);
      } catch (calErr) {
        console.error("Google Calendar error (non-blocking):", calErr);
      }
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

    // ── HARD GUARDS — deterministic post-generation safety ──
    const preGuardResponse = finalResponse;
    const guardResult = applyHardGuards({
      response: finalResponse,
      intent: classification.intent,
      phase: phase.phase,
      cpfConfirmed,
      inboundMessage: message,
      valorComJuros: config._valorComJuros,
    });
    if (guardResult.violations.length > 0) {
      finalResponse = guardResult.response;
      juliaOpInfo("guard_triggered", {
        case_id,
        tenant_id,
        turn,
        rules: guardResult.violations.map((v) => v.rule),
        actions: guardResult.violations.map((v) => v.action),
      });

      if (guardResult.blocked) {
        sb().from("integration_logs").insert({
          tenant_id,
          source: "ai-agent",
          endpoint: "hard-guards",
          severity: "warn",
          message: `GUARD_8_INFLATED_VALUE bloqueado para caso ${case_id}: valor inflado substituído pelo correto`.substring(0, 500),
          request_body: JSON.stringify({ original_response: preGuardResponse.substring(0, 500) }),
          response_body: JSON.stringify(guardResult.violations.filter((v) => v.rule === "GUARD_8_INFLATED_VALUE")),
        }).catch(() => {});
      }
    }

    // ── Compose full outbound (prefix + main response for logging) ──
    const fullOutbound = doubleMessagePrefix ? `${doubleMessagePrefix}\n---\n${finalResponse}` : finalResponse;

    // Register interaction(s) (pending until Z-API confirms)
    if (doubleMessagePrefix) {
      // Register prefix as separate interaction
      await supabase.from("case_interactions").insert({
        tenant_id, case_id, channel: channel || "whatsapp",
        emitter_type: "ai", emitter_name: "Julia", content: doubleMessagePrefix,
        content_type: "text", delivery_status: "pending",
        interaction_classification: "response",
      });
    }
    const { data: interaction, error: interactionInsertErr } = await supabase.from("case_interactions").insert({
      tenant_id, case_id, channel: channel || "whatsapp",
      emitter_type: "ai", emitter_name: "Julia", content: finalResponse,
      content_type: "text", delivery_status: "pending",
      interaction_classification: isPromise ? "promise" : "response",
    }).select().single();
    if (interactionInsertErr) console.error("Outbound interaction insert failed:", interactionInsertErr.message);

    if (action && interaction) {
      await supabase.from("ai_agent_actions").update({
        outbound_message: fullOutbound, resulting_interaction_id: interaction.id,
        guardrails_checked: {
          model_tier: routerResult.tier,
          model_tier_reason: routerResult.reason,
          model: routerResult.model,
          hard_guard_violations: guardResult.violations,
        },
      }).eq("id", action.id);
    }

    // ── Send via WhatsApp (Z-API direto; mesmo canal para webhook e dispatch manual) ──
    let zapiDelivered = true;
    const sendPhone = webhookPhone
      || (message === "__SYSTEM_INITIATE__" && caseData?.debtors?.phone_primary ? sanitizePhone(caseData.debtors.phone_primary) : null);

    if (sendPhone) {
      juliaOpInfo("zapi_outbound_attempt", {
        case_id,
        tenant_id,
        turn,
        source: webhookPhone ? "webhook" : "system_initiate",
        phone_suffix: sendPhone.slice(-4),
      });
      if (doubleMessagePrefix) {
        const { ok1, ok2 } = await sendWhatsAppDouble(sendPhone, doubleMessagePrefix, finalResponse, 1500);
        zapiDelivered = ok1 && ok2;
        if (!zapiDelivered) juliaOpError("whatsapp_send_failed", { case_id, tenant_id, turn, double: true, ok1, ok2 });
        else juliaOpInfo("reply_send_success", { case_id, tenant_id, turn, double: true });
      } else {
        zapiDelivered = await sendWhatsApp(sendPhone, finalResponse);
        if (!zapiDelivered) juliaOpError("whatsapp_send_failed", { case_id, tenant_id, turn });
        else juliaOpInfo("reply_send_success", { case_id, tenant_id, turn });
      }
    } else if (message === "__SYSTEM_INITIATE__") {
      juliaOpWarn("dispatch_no_phone", { case_id, tenant_id, turn, debtor_id: caseData?.debtor_id });
      zapiDelivered = false;
    }

    // Update interaction delivery status based on Z-API result
    if (interaction?.id) {
      try {
        await supabase.from("case_interactions").update({
          delivery_status: zapiDelivered ? "sent" : "failed",
        }).eq("id", interaction.id);
      } catch (_) { /* non-blocking */ }
    }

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

    // ── v3 detection: emotional intent + negotiation intent ──
    const clientIntent = detectNegotiationIntent(message);
    const clientEmotionalIntent = detectEmotionalIntent(message);
    const clientReadyToClose = isReadyToClose(message);
    console.log(`[Julia v3] Intent: ${clientIntent}, Emotional: ${clientEmotionalIntent}, ReadyToClose: ${clientReadyToClose}`);

    // Track semantic loop — same topic repeating without progress
    const prevObjection = session.last_objection_type || null;
    const loopSafeIntents = new Set([
      "duvida_sobre_principal",
      "duvida_sobre_valor",
    ]);
    const sameTopic =
      prevObjection &&
      clientEmotionalIntent !== "ambiguous" &&
      clientEmotionalIntent === prevObjection &&
      !loopSafeIntents.has(clientEmotionalIntent);
    const nextSemanticLoopCount = sameTopic ? (session.semantic_loop_count || 0) + 1 : 0;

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
          if (detectedSubstep === PHASE5_SUBSTEPS.DONE) {
            const dv = Number(session.deal_value) || Number(config._valorComJuros) || Number(caseData.total_debt) || 0;
            const di = Math.max(1, Math.round(Number(session.deal_installments) || 1));
            const de = Number(session.deal_entrada) > 0
              ? Number(session.deal_entrada)
              : Math.ceil(dv * DEAL_POLICY.MIN_ENTRADA_PCT * 100) / 100;
            fireGenerateAgreement(
              case_id,
              tenant_id,
              buildDadosAcordoForGenerateAgreement(dv, de, di),
            );
          }
        }
        // If detectedIdx <= currentSubstepIdx, do NOT regress — keep current substep
      }
    }

    // Compute granular negotiation_state for post-send
    const postSendState = (() => {
      if (nextPhase <= 1) return nextIdentityConfirmed ? "contato_confirmado" : "novo_contato";
      if (nextPhase === 2) return nextCpfConfirmed ? "identidade_validada" : "identidade_validando";
      if (nextPhase === 3) return nextPresentationDone ? "divida_reconhecida" : "divida_apresentada";
      if (nextPhase === 4) {
        if (config._scheduledDate) return "agendado";
        if (config._clientParcelas) return "parcelas_escolhidas";
        return "negociacao_em_andamento";
      }
      if (nextPhase >= 5) return addressConfirmed ? "formalizacao_valores" : "formalizacao_endereco";
      return "novo_contato";
    })();

    await supabase.from("ai_sessions").update({
      total_turns: turn,
      turns_without_progress: noProgress,
      negotiation_phase: nextPhase,
      current_phase: nextPhase,
      identidade_confirmada: nextIdentityConfirmed,
      cpf_confirmado: nextCpfConfirmed,
      negotiation_state: postSendState,
      // v3 fields
      semantic_loop_count: nextSemanticLoopCount,
      last_objection_type: clientEmotionalIntent !== "ambiguous" ? clientEmotionalIntent : (session.last_objection_type || null),
      ready_to_close: clientReadyToClose || session.ready_to_close || false,
      interest_level: clientIntent === "acceptance" ? "alto" : clientIntent === "ready_to_close" ? "medio" : (session.interest_level || null),
      principal_already_disclosed: session.principal_already_disclosed || /valor principal|principal.*era|original.*foi/i.test(finalResponse),
      interest_explanation_given: session.interest_explanation_given === true,
      total_already_disclosed: session.total_already_disclosed || /R\$.*\d/.test(finalResponse) && persistedPhase >= 3,
      customer_goal: clientEmotionalIntent === "interesse_em_quitar" ? "avista"
        : clientEmotionalIntent === "interesse_em_parcelar" ? "parcelado"
        : clientEmotionalIntent === "pedido_de_desconto" ? "desconto"
        : clientEmotionalIntent === "pedido_de_mais_tempo" ? "prazo"
        : (session.customer_goal || null),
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

    if (sendPhone && !zapiDelivered) {
      return juliaJson(corsHeaders, 200, juliaEnvelope(
        false,
        "whatsapp_send_failed",
        JULIA_IA_MESSAGES.whatsapp_send_failed,
        {
          handoff: false,
          response: finalResponse,
          classification: { intent: classification.intent, sentiment: classification.sentiment },
          turn,
          phase: phase.phase,
          is_promise: isPromise,
          dispatch_ok: false,
          correlation_id: correlationId,
        },
      ));
    }

    if (message === "__SYSTEM_INITIATE__" && !sendPhone) {
      juliaOpError("dispatch_no_phone_envelope", { case_id, tenant_id, turn });
      return juliaJson(corsHeaders, 200, juliaEnvelope(
        false,
        "debtor_no_phone",
        JULIA_IA_MESSAGES.debtor_no_phone,
        {
          handoff: false,
          response: finalResponse,
          classification: { intent: classification.intent, sentiment: classification.sentiment },
          turn,
          phase: phase.phase,
          is_promise: isPromise,
          dispatch_ok: false,
          correlation_id: correlationId,
        },
      ));
    }

    if (message === "__SYSTEM_INITIATE__" && sendPhone && zapiDelivered) {
      juliaOpInfo("dispatch_ok", { case_id, tenant_id, turn, phase: phase.phase });
    }

    const baseOkBody: Record<string, unknown> = {
      handoff: false,
      response: finalResponse,
      classification: { intent: classification.intent, sentiment: classification.sentiment },
      turn,
      phase: phase.phase,
      is_promise: isPromise,
    };
    if (message === "__SYSTEM_INITIATE__") {
      baseOkBody.dispatch_ok = !!(sendPhone && zapiDelivered);
      baseOkBody.correlation_id = correlationId;
    }
    return juliaJson(corsHeaders, 200, juliaEnvelope(true, null, null, baseOkBody));

  } catch (e) {
    const errMsg = e instanceof Error ? `${e.name}: ${e.message}\n${e.stack}` : String(e);
    const errorType = e instanceof Error ? e.name : "non_error_throw";
    const errorPreview = e instanceof Error ? e.message.substring(0, 240) : String(e).substring(0, 240);
    juliaOpError("internal_critical", {
      correlation_id: correlationId,
      error_name: errorType,
      message_preview: errorPreview,
    });
    console.error(`AI agent critical error [${correlationId}]:`, errMsg);

    // Persist full error to integration_logs for post-mortem debugging
    try {
      await sb().from("integration_logs").insert({
        tenant_id: "00000000-0000-0000-0000-000000000001",
        source: "ai-agent",
        endpoint: "internal_critical",
        severity: "error",
        message: `[${correlationId}] ${errorType}: ${errorPreview}`.substring(0, 500),
        request_body: JSON.stringify({ stack: e instanceof Error ? (e.stack || "").substring(0, 800) : null }),
      });
    } catch (_) { /* best effort */ }

    // Release lock on error
    if (convSessionId) {
      try { await releaseLock(sb(), convSessionId); } catch (_) {}
    }
    // Try fallback reply
    if (webhookPhone) {
      try { await sendWhatsApp(webhookPhone, FALLBACK_MSG_TEMPLATE(debtorFirstName)); } catch (_) {}
    }
    return juliaJson(corsHeaders, 200, juliaEnvelope(
      false,
      "internal_error_handled",
      JULIA_IA_MESSAGES.internal_error_handled,
      {
        note: "internal_error_handled",
        correlation_id: correlationId,
        error_type: errorType,
        error_message: errorPreview,
      },
    ));
  }
}));
