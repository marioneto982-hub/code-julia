/**
 * RECUPERACRM — JWT auth helpers for Edge Functions
 *
 * Extracts the caller's verified tenant_id from the JWT Bearer token.
 * NEVER trusts tenant_id from the request body — always derives from the JWT.
 *
 * Usage:
 *   const callerCtx = await getCallerContext(req, adminClient());
 *   if (!callerCtx.ok) return errorResponse(callerCtx.error, callerCtx.status);
 *   const { userId, tenantId } = callerCtx;
 */

import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export interface CallerContext {
  ok: true;
  userId: string;
  tenantId: string;
  role?: string;
}

export interface CallerContextError {
  ok: false;
  error: string;
  status: number;
}

function isCallerContextError(
  r: CallerContext | CallerContextError,
): r is CallerContextError {
  return r.ok === false;
}

/**
 * Extracts and validates the caller's identity from the request JWT.
 * Returns { ok: true, userId, tenantId } on success, or { ok: false, error, status } on failure.
 *
 * Security guarantees:
 * - JWT signature is validated by Supabase auth.getUser()
 * - tenant_id is looked up from the database (user_roles table), NOT from the request body
 * - If the user has no tenant assigned, access is denied
 */
export async function getCallerContext(
  req: Request,
  sb: SupabaseClient
): Promise<CallerContext | CallerContextError> {
  // 1. Extract Bearer token
  const authHeader = req.headers.get("Authorization") ?? "";
  const jwt = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!jwt) {
    return { ok: false, error: "Token de autorização ausente", status: 401 };
  }

  // 2. Verify JWT and extract user id
  const { data: { user }, error: authError } = await sb.auth.getUser(jwt);
  if (authError || !user) {
    return { ok: false, error: "Token inválido ou expirado", status: 401 };
  }

  // 3. Look up tenant + role from user_roles (source of truth — cannot be spoofed by client)
  const { data: roleRow, error: roleError } = await sb
    .from("user_roles")
    .select("tenant_id, role")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleError) {
    console.error("getCallerContext: user_roles lookup failed:", roleError.message);
    return { ok: false, error: "Erro ao verificar tenant do usuário", status: 500 };
  }

  if (!roleRow?.tenant_id) {
    return { ok: false, error: "Usuário sem tenant atribuído", status: 403 };
  }

  return { ok: true, userId: user.id, tenantId: roleRow.tenant_id, role: roleRow.role ?? undefined };
}

/**
 * Asserts that a given resource's tenant_id matches the caller's tenant_id.
 * Returns an error object if they don't match, or null if OK.
 */
export function assertTenantOwnership(
  resourceTenantId: string,
  callerTenantId: string,
  resourceName = "recurso"
): { error: string; status: number } | null {
  if (resourceTenantId !== callerTenantId) {
    return {
      error: `Acesso negado: ${resourceName} não pertence ao seu tenant`,
      status: 403,
    };
  }
  return null;
}

/** Resolução de tenant para Edge Functions com service role: JWT do usuário, secret interno ou service role key. */
export type EdgeTenantResolution =
  | { ok: true; tenantId: string; internal: boolean }
  | { ok: false; error: string; status: number };

/** Estreitamento seguro para o Editor / TypeScript com `strict: false`. */
export function isTenantResolutionFailure(
  r: EdgeTenantResolution,
): r is { ok: false; error: string; status: number } {
  return r.ok === false;
}

/**
 * - Chamada externa (browser/app): JWT obrigatório; tenant vem de user_roles (body tenant_id ignorado).
 * - Chamada interna: header X-Internal-Secret = INTERNAL_EDGE_SECRET, ou Bearer = SUPABASE_SERVICE_ROLE_KEY;
 *   nesses casos usa tenant_id do body (obrigatório).
 */
export async function resolveEdgeTenantId(
  req: Request,
  sb: SupabaseClient,
  bodyTenantId: unknown,
): Promise<EdgeTenantResolution> {
  const bodyTid = typeof bodyTenantId === "string" ? bodyTenantId.trim() : "";

  const internalSecret = Deno.env.get("INTERNAL_EDGE_SECRET") ?? "";
  const hdrSecret = req.headers.get("X-Internal-Secret") ?? "";
  if (internalSecret && hdrSecret === internalSecret) {
    if (!bodyTid) {
      return { ok: false, error: "tenant_id obrigatório em chamada interna autenticada", status: 400 };
    }
    return { ok: true, tenantId: bodyTid, internal: true };
  }

  const authHeader = req.headers.get("Authorization") ?? "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (serviceKey && bearer === serviceKey) {
    if (!bodyTid) {
      return { ok: false, error: "tenant_id obrigatório quando usando credencial de serviço", status: 400 };
    }
    return { ok: true, tenantId: bodyTid, internal: true };
  }

  const caller = await getCallerContext(req, sb);
  if (isCallerContextError(caller)) {
    return { ok: false, error: caller.error, status: caller.status };
  }
  return { ok: true, tenantId: caller.tenantId, internal: false };
}

// ─── Role-based authorization ───

/** Roles allowed to dispatch Júlia IA via internal API call. */
const JULIA_DISPATCH_ROLES = new Set([
  "super_admin",
  "tenant_admin",
  "supervisor",
  "operator",
]);

/**
 * Checks if a user role is authorized to dispatch Júlia.
 * Returns null if authorized, or { error, status } if not.
 */
export function assertDispatchRole(
  role: string | undefined | null,
): { error: string; status: number } | null {
  if (!role || !JULIA_DISPATCH_ROLES.has(role)) {
    return {
      error: `Perfil "${role || "desconhecido"}" não autorizado a disparar a Júlia`,
      status: 403,
    };
  }
  return null;
}
