/**
 * RECUPERACRM — Julia Hybrid AI Layer
 *
 * Roteamento entre Gemini Flash (triagem/simples) e Claude Sonnet (negociação/complexo).
 *
 * Regras de escalada:
 * - Fase >= 4 → Claude obrigatório
 * - Classificação NEGOCIACAO/COMPLEXO → Claude obrigatório
 * - Sentimento hostile/distressed → Claude obrigatório
 * - Cliente contestou dívida ou rejeitou proposta → Claude obrigatório
 * - Demais → Gemini Flash (rápido, < 3s)
 */

export type AiModel = "gemini" | "claude";

export interface RouteDecision {
  model: AiModel;
  reason: string;
}

/**
 * Selects the AI model based on classification, phase, and conversation memory.
 */
export function selectModel(
  classification: { intent: string; sentiment: string },
  phase: number,
  memory: { flags: { contestouDivida: boolean; pediuHumano: boolean } },
): RouteDecision {
  // Phase 4+ (negociação/fechamento) → Claude obrigatório
  if (phase >= 4) return { model: "claude", reason: "phase_negotiation" };

  // Intenções complexas → Claude
  const CLAUDE_INTENTS = new Set([
    "negotiation_request",
    "value_contestation",
    "debt_denial",
    "hostility",
    "irritation",
    "legal_threat",
    "out_of_policy_request",
  ]);
  if (CLAUDE_INTENTS.has(classification.intent)) {
    return { model: "claude", reason: `intent_${classification.intent}` };
  }

  // Sentimento hostil/angustiado → Claude
  if (["hostile", "distressed"].includes(classification.sentiment)) {
    return { model: "claude", reason: "sentiment_complex" };
  }

  // Cliente contestou dívida em mensagens anteriores → Claude
  if (memory.flags.contestouDivida) {
    return { model: "claude", reason: "debt_contested" };
  }

  // Tudo mais → Gemini Flash (rápido)
  return { model: "gemini", reason: "simple" };
}

/**
 * Calls Claude Sonnet API with retry (2x).
 * Timeout: 25s per attempt.
 * Falls back gracefully — caller should try Gemini if this returns { ok: false }.
 */
export async function callClaude(
  apiKey: string,
  messages: Array<{ role: string; content: string }>,
  opts: { temperature?: number; maxTokens?: number } = {},
): Promise<{ ok: boolean; content?: string }> {
  const sysMsg = messages.find((m) => m.role === "system");
  const convMsgs = messages.filter((m) => m.role !== "system");

  // Ensure messages alternate correctly and start with "user"
  const apiMessages: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const m of convMsgs) {
    const role = m.role === "assistant" ? ("assistant" as const) : ("user" as const);
    // Merge consecutive same-role messages
    if (apiMessages.length > 0 && apiMessages[apiMessages.length - 1].role === role) {
      apiMessages[apiMessages.length - 1].content += "\n" + m.content;
    } else {
      apiMessages.push({ role, content: m.content });
    }
  }

  // Claude requires first message to be "user"
  if (apiMessages.length > 0 && apiMessages[0].role !== "user") {
    apiMessages.unshift({ role: "user", content: "(início da conversa)" });
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25_000);

      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: opts.maxTokens ?? 512,
          system: sysMsg?.content || "",
          messages: apiMessages,
          temperature: opts.temperature ?? 0.7,
        }),
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (!resp.ok) {
        const errText = await resp.text().catch(() => "");
        console.error(
          `[julia-hybrid] Claude API error (attempt ${attempt}): ${resp.status} ${errText.substring(0, 200)}`,
        );
        continue;
      }

      const data = await resp.json();
      const text = data.content?.[0]?.text;
      if (text) {
        console.log(`[julia-hybrid] Claude response OK (attempt ${attempt}, ${text.length} chars)`);
        return { ok: true, content: text };
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      console.error(`[julia-hybrid] Claude call error (attempt ${attempt}): ${msg}`);
    }
  }

  console.warn("[julia-hybrid] Claude failed after 2 attempts — caller should fallback to Gemini");
  return { ok: false };
}
