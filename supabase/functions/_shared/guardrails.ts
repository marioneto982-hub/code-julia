/**
 * RECUPERACRM STABILITY GUARDRAILS V1
 * 
 * Módulo reutilizável para Edge Functions com:
 * - Idempotência via INSERT ON CONFLICT
 * - Logging estruturado (console + audit_logs para erros/críticos)
 * - Validação de inputs
 * - Try/catch obrigatório com resposta padronizada
 */

import { createClient, SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_ALLOW_HEADERS =
  "authorization, x-client-info, apikey, content-type, x-internal-secret, x-zapi-webhook-secret, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version";

/** Origens do app (navegador). Inclui dev local. */
const ALLOWED_BROWSER_ORIGINS = [
  "https://recuperacrm.com.br",
  "https://www.recuperacrm.com.br",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

/** Último segmento da URL da função: webhooks / integrações servidor‑a‑servidor mantêm CORS aberto. */
const OPEN_CORS_FUNCTIONS = new Set([
  "payment-webhook",
  "zapsign-webhook",
  "voip-webhook",
  "deliver-outbound-webhook",
  "ai-agent",
  "send-whatsapp",
  "api-import-cases",
  "overdue-handler",
  "process-message-queue",
  "enqueue-inbound-message",
  "integration-hub",
]);

/**
 * Webhooks públicos devem continuar respondendo 200 em erro não tratado
 * para evitar retries agressivos do provedor. Chamadas autenticadas
 * (frontend ou edge-to-edge) devem receber HTTP 500 real.
 */
const SOFT_FAIL_FUNCTIONS = new Set([
  "payment-webhook",
  "zapsign-webhook",
  "voip-webhook",
  "deliver-outbound-webhook",
  "ai-agent",
  "enqueue-inbound-message",
]);

function functionSlugFromRequestUrl(reqUrl: string): string {
  try {
    const parts = new URL(reqUrl).pathname.split("/").filter(Boolean);
    return parts[parts.length - 1] ?? "";
  } catch {
    return "";
  }
}

/**
 * CORS: browsers do CRM somente em origens permitidas; webhooks e funções integração sem Origin (ou lista aberta) usam *.
 */
export function corsHeadersFor(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const fn = functionSlugFromRequestUrl(req.url);

  let allowOrigin = "*";
  if (origin) {
    if (OPEN_CORS_FUNCTIONS.has(fn)) {
      allowOrigin = "*";
    } else if (ALLOWED_BROWSER_ORIGINS.includes(origin)) {
      allowOrigin = origin;
    } else {
      allowOrigin = ALLOWED_BROWSER_ORIGINS[1] ?? "https://www.recuperacrm.com.br";
    }
  }

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": CORS_ALLOW_HEADERS,
  };
}

/** Legado estático — preferir activeCorsHeaders() dentro de handlers com guardedHandler. */
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": CORS_ALLOW_HEADERS,
};

let _activeCorsRequest: Request | null = null;

/** Usar ao montar Response manual (ex.: ai-agent) dentro do ciclo guardedHandler. */
export function activeCorsHeaders(): Record<string, string> {
  return _activeCorsRequest ? corsHeadersFor(_activeCorsRequest) : { ...corsHeaders };
}

// ─── Service role JWT detection ───
// String comparison of the full JWT is unreliable (env var may differ from cron JWT).
// Instead, decode the JWT payload and check if role === "service_role".
const SUPABASE_PROJECT_REF = "fpbpsemgbynkwzbcpixa";

export function isServiceRoleRequest(req: Request): boolean {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return false;
  const jwt = authHeader.slice(7);
  try {
    // Decode JWT payload (base64url → JSON)
    const payloadB64 = jwt.split(".")[1];
    if (!payloadB64) return false;
    const payload = JSON.parse(atob(payloadB64.replace(/-/g, "+").replace(/_/g, "/")));
    return payload.role === "service_role" && payload.ref === SUPABASE_PROJECT_REF;
  } catch {
    return false;
  }
}

export function isInternalRequest(req: Request): boolean {
  const internalSecret = Deno.env.get("INTERNAL_EDGE_SECRET") ?? "";
  return !!internalSecret && req.headers.get("x-internal-secret") === internalSecret;
}

/** Check if request is authorized (service role JWT OR internal edge secret) */
export function isAuthorizedInternal(req: Request): boolean {
  return isServiceRoleRequest(req) || isInternalRequest(req);
}

/**
 * Auth dedicada ao webhook HTTP `enqueue-inbound-message` (tráfego externo tipo Z-API).
 * Não reutiliza INTERNAL_EDGE_SECRET — esse segredo permanece só para edge-to-edge interno.
 *
 * Env: ZAPI_WEBHOOK_SECRET
 * Header: X-Zapi-Webhook-Secret (valor deve coincidir com o secret).
 * Fail-closed: env ausente ou vazio → não autoriza.
 */
export function isAuthorizedZapiInboundWebhook(req: Request): boolean {
  const expected = Deno.env.get("ZAPI_WEBHOOK_SECRET") ?? "";
  if (!expected) return false;
  const provided = req.headers.get("x-zapi-webhook-secret") ?? "";
  return provided.length > 0 && provided === expected;
}

// ─── Admin client singleton-like ───
export function adminClient(): SupabaseClient {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

// ─── Structured log entry ───
interface LogContext {
  functionName: string;
  action?: string;
  tenantId?: string;
  entityId?: string;
  extra?: Record<string, unknown>;
}

export function logStart(ctx: LogContext) {
  console.log(JSON.stringify({
    level: "info",
    event: "fn_start",
    fn: ctx.functionName,
    action: ctx.action,
    tenant: ctx.tenantId,
    entity: ctx.entityId,
    ts: new Date().toISOString(),
    ...ctx.extra,
  }));
}

export function logEnd(ctx: LogContext, durationMs: number, success: boolean) {
  console.log(JSON.stringify({
    level: success ? "info" : "error",
    event: "fn_end",
    fn: ctx.functionName,
    action: ctx.action,
    tenant: ctx.tenantId,
    entity: ctx.entityId,
    durationMs,
    success,
    ts: new Date().toISOString(),
  }));
}

export function logError(ctx: LogContext, error: unknown) {
  const msg = error instanceof Error ? error.message : String(error);
  console.error(JSON.stringify({
    level: "error",
    event: "fn_error",
    fn: ctx.functionName,
    action: ctx.action,
    tenant: ctx.tenantId,
    entity: ctx.entityId,
    error: msg,
    ts: new Date().toISOString(),
  }));
}

// ─── Write critical errors to audit_logs ───
export async function auditError(
  sb: SupabaseClient,
  ctx: LogContext,
  error: unknown
) {
  const msg = error instanceof Error ? error.message : String(error);
  try {
    await sb.from("audit_logs").insert({
      entity_type: "edge_function",
      entity_id: ctx.entityId || ctx.functionName,
      action: `fn.${ctx.functionName}.error`,
      action_description: `Error in ${ctx.functionName}${ctx.action ? `:${ctx.action}` : ""}: ${msg}`,
      actor_type: "system",
      source: ctx.functionName,
      criticality: "high",
      tenant_id: ctx.tenantId || null,
    });
  } catch (e) {
    console.error("Failed to write audit error log:", e);
  }
}

// ─── Idempotency check ───
// Returns true if this key was already processed (duplicate → skip)
export async function isDuplicate(
  sb: SupabaseClient,
  idempotencyKey: string,
  functionName: string,
  ttlMinutes = 5
): Promise<boolean> {
  if (!idempotencyKey) return false;

  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000).toISOString();

  const { data, error } = await sb
    .from("idempotency_keys")
    .insert({
      idempotency_key: idempotencyKey,
      function_name: functionName,
      expires_at: expiresAt,
    })
    .select("id")
    .maybeSingle();

  // If insert returned no rows (conflict) → duplicate
  if (!data && !error) return true;
  // If explicit conflict error → duplicate
  if (error?.code === "23505") return true;

  return false;
}

// ─── Input validation helper ───
export interface ValidationRule {
  field: string;
  required?: boolean;
  type?: "string" | "number" | "boolean" | "object";
  minLength?: number;
  min?: number;
  max?: number;
}

export function validateInputs(
  body: Record<string, unknown>,
  rules: ValidationRule[]
): string | null {
  for (const rule of rules) {
    const val = body[rule.field];

    if (rule.required && (val === undefined || val === null || val === "")) {
      return `Campo obrigatório ausente: ${rule.field}`;
    }

    if (val !== undefined && val !== null) {
      if (rule.type === "string" && typeof val !== "string") {
        return `${rule.field} deve ser string`;
      }
      if (rule.type === "number" && typeof val !== "number") {
        return `${rule.field} deve ser número`;
      }
      if (rule.type === "boolean" && typeof val !== "boolean") {
        return `${rule.field} deve ser boolean`;
      }
      if (rule.type === "object" && typeof val !== "object") {
        return `${rule.field} deve ser objeto`;
      }
      if (rule.minLength && typeof val === "string" && val.length < rule.minLength) {
        return `${rule.field} deve ter pelo menos ${rule.minLength} caracteres`;
      }
      if (rule.min !== undefined && typeof val === "number" && val < rule.min) {
        return `${rule.field} deve ser >= ${rule.min}`;
      }
      if (rule.max !== undefined && typeof val === "number" && val > rule.max) {
        return `${rule.field} deve ser <= ${rule.max}`;
      }
    }
  }
  return null;
}

// ─── Standard response helpers ───
export function okResponse(data: unknown) {
  return jsonResponse(data, 200);
}

/** Resposta JSON com status HTTP explícito (erros de validação devem ser ≠ 2xx para callers que usam `res.ok`). */
export function jsonResponse(data: unknown, status: number) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...activeCorsHeaders(), "Content-Type": "application/json" },
  });
}

export function errorResponse(msg: string, status = 400) {
  return new Response(JSON.stringify({ error: msg }), {
    status,
    headers: { ...activeCorsHeaders(), "Content-Type": "application/json" },
  });
}

export function duplicateResponse() {
  return new Response(JSON.stringify({ skipped: true, reason: "duplicate_request" }), {
    status: 200,
    headers: { ...activeCorsHeaders(), "Content-Type": "application/json" },
  });
}

export function shouldReturnOkOnUnhandledError(functionName: string, req: Request): boolean {
  return SOFT_FAIL_FUNCTIONS.has(functionName) && !req.headers.get("authorization");
}

// ─── Guarded handler wrapper ───
// Wraps the entire function logic with logging, try/catch, and CORS preflight
type HandlerFn = (req: Request) => Promise<Response>;

export function guardedHandler(functionName: string, handler: HandlerFn): HandlerFn {
  return async (req: Request): Promise<Response> => {
    // CORS preflight
    if (req.method === "OPTIONS") {
      return new Response(null, { headers: corsHeadersFor(req) });
    }

    const startTime = Date.now();
    const ctx: LogContext = { functionName };

    logStart(ctx);

    _activeCorsRequest = req;
    try {
      const response = await handler(req);
      const duration = Date.now() - startTime;
      logEnd(ctx, duration, response.ok);
      return response;
    } catch (error) {
      const duration = Date.now() - startTime;
      logError(ctx, error);
      logEnd(ctx, duration, false);

      // Write critical error to audit_logs
      try {
        const sbClient = adminClient();
        await auditError(sbClient, ctx, error);
      } catch (_) { /* best effort */ }

      const msg = error instanceof Error ? error.message : "Internal error";
      if (shouldReturnOkOnUnhandledError(functionName, req)) {
        return okResponse({ ok: false, error: msg, code: 500 });
      }

      return jsonResponse({ ok: false, error: msg, code: 500 }, 500);
    } finally {
      _activeCorsRequest = null;
    }
  };
}
