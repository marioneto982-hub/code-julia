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

// ─── CORS padrão ───
export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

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
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function errorResponse(msg: string, status = 400) {
  return new Response(JSON.stringify({ error: msg }), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export function duplicateResponse() {
  return new Response(JSON.stringify({ skipped: true, reason: "duplicate_request" }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// ─── Guarded handler wrapper ───
// Wraps the entire function logic with logging, try/catch, and CORS preflight
type HandlerFn = (req: Request) => Promise<Response>;

export function guardedHandler(functionName: string, handler: HandlerFn): HandlerFn {
  return async (req: Request): Promise<Response> => {
    // CORS preflight
    if (req.method === "OPTIONS") {
      return new Response(null, { headers: corsHeaders });
    }

    const startTime = Date.now();
    const ctx: LogContext = { functionName };

    logStart(ctx);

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
      return okResponse({ ok: true, note: "internal_error_handled", error: msg });
    }
  };
}
