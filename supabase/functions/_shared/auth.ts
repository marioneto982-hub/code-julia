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
}

export interface CallerContextError {
  ok: false;
  error: string;
  status: number;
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

  // 3. Look up tenant from user_roles (source of truth — cannot be spoofed by client)
  const { data: roleRow, error: roleError } = await sb
    .from("user_roles")
    .select("tenant_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (roleError) {
    console.error("getCallerContext: user_roles lookup failed:", roleError.message);
    return { ok: false, error: "Erro ao verificar tenant do usuário", status: 500 };
  }

  if (!roleRow?.tenant_id) {
    return { ok: false, error: "Usuário sem tenant atribuído", status: 403 };
  }

  return { ok: true, userId: user.id, tenantId: roleRow.tenant_id };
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
