/**
 * Logs estruturados (uma linha JSON) para operação da Júlia — facilita grep em Edge Logs.
 * Evitar PII: não logar telefone completo, CPF ou corpo de mensagem.
 */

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
