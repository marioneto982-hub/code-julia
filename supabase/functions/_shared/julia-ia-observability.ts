/**
 * Logs estruturados (uma linha JSON) para operação da Júlia.
 * Erros são persistidos em audit_logs para visibilidade pós-mortem.
 * Evitar PII: não logar telefone completo, CPF ou corpo de mensagem.
 */

// ETAPA 5: import dinâmico de guardrails para que o caminho `info` (volume alto)
// não force resolução de https://esm.sh durante testes Node/Vitest. Só carrega
// adminClient quando há warn/error a persistir.

type JuliaLogLevel = "info" | "warn" | "error";

function juliaStructured(level: JuliaLogLevel, event: string, fields: Record<string, unknown> = {}) {
  const row = {
    origin: "ai-agent",
    level,
    event,
    ts: new Date().toISOString(),
    ...fields,
  };
  const line = JSON.stringify(row);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);

  // Persist errors and warnings to audit_logs (best-effort, fire-and-forget)
  if (level === "error" || level === "warn") {
    void (async () => {
      try {
        const { adminClient } = await import("./guardrails.ts");
        const sb = adminClient();
        sb.from("audit_logs").insert({
          action: `julia_${event}`,
          criticality: level,
          context: row,
          source: "ai-agent",
          actor_type: "system",
          actor_name: "Julia IA",
          entity_type: "ai_session",
          entity_id: typeof fields.case_id === "string" ? fields.case_id : null,
          tenant_id: typeof fields.tenant_id === "string" ? fields.tenant_id : null,
          action_description: typeof fields.message_preview === "string" ? fields.message_preview.substring(0, 200) : event,
        }).then(() => {}).catch(() => {});
      } catch (_) { /* never block the main flow */ }
    })();
  }
}

/** Eventos de operação (volume moderado). */
export function juliaOpInfo(event: string, fields?: Record<string, unknown>) {
  juliaStructured("info", event, fields);
}

export function juliaOpWarn(event: string, fields?: Record<string, unknown>) {
  juliaStructured("warn", event, fields);
}

export function juliaOpError(event: string, fields?: Record<string, unknown>) {
  juliaStructured("error", event, fields);
}
