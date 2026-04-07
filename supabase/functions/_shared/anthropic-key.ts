/**
 * anthropic-key.ts — Resolve the Anthropic API key for a given tenant.
 *
 * Resolution order:
 *   1. Encrypted key stored in `tenant_ai_config` for the tenant (preferred)
 *   2. ANTHROPIC_API_KEY env secret (global fallback)
 *
 * Returns null if neither source is available so callers can return a clear error.
 */

import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { safeDecrypt } from "./crypto.ts";

/**
 * Resolves the Anthropic API key for a tenant.
 * Falls back to the global ANTHROPIC_API_KEY env var if no per-tenant key is saved.
 *
 * @returns The plaintext API key, or null if unavailable.
 */
export async function resolveAnthropicKey(
  sb: SupabaseClient,
  tenantId: string,
): Promise<string | null> {
  // 1. Try per-tenant key from DB
  try {
    const { data } = await sb
      .from("tenant_ai_config")
      .select("api_key_encrypted")
      .eq("tenant_id", tenantId)
      .eq("provider", "anthropic")
      .eq("ativo", true)
      .maybeSingle();

    if (data?.api_key_encrypted) {
      const plain = await safeDecrypt(sb, data.api_key_encrypted, "anthropic-key:tenant");
      if (plain) return plain;
    }
  } catch (err) {
    console.warn(JSON.stringify({
      origin: "anthropic-key:resolveAnthropicKey",
      warning: "failed_to_load_tenant_key",
      tenantId,
      message: err instanceof Error ? err.message : String(err),
      ts: new Date().toISOString(),
    }));
  }

  // 2. Global env fallback
  const envKey = Deno.env.get("ANTHROPIC_API_KEY")?.trim();
  return envKey || null;
}
