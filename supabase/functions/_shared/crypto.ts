/**
 * RECUPERACRM — Crypto helpers (fail-closed)
 * 
 * Descriptografia de credenciais de tenants via pgp_sym_decrypt.
 * Usa ENCRYPTION_KEY do Deno.env, passa como parâmetro à RPC decrypt_api_key_with_key.
 * 
 * Se ENCRYPTION_KEY não estiver no env → EncryptionKeyNotConfiguredError (503).
 * Se decrypt falhar → DecryptionFailedError (500).
 * NUNCA loga valor descriptografado.
 */

import { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

export class EncryptionKeyNotConfiguredError extends Error {
  constructor() {
    super("ENCRYPTION_KEY_NOT_CONFIGURED");
    this.name = "EncryptionKeyNotConfiguredError";
  }
}

export class DecryptionFailedError extends Error {
  constructor(context: string) {
    super(`CREDENTIAL_DECRYPTION_FAILED:${context}`);
    this.name = "DecryptionFailedError";
  }
}

/**
 * Descriptografa uma credencial armazenada via pgp_sym_encrypt.
 * 
 * @throws EncryptionKeyNotConfiguredError se ENCRYPTION_KEY ausente no env
 * @throws DecryptionFailedError se o decrypt retornar null/erro
 */
/**
 * Criptografa uma credencial via pgp_sym_encrypt, passando a chave como parâmetro.
 * Usa a mesma ENCRYPTION_KEY do env (Edge Function secrets).
 *
 * @throws EncryptionKeyNotConfiguredError se ENCRYPTION_KEY ausente no env
 * @throws Error se a RPC retornar erro
 */
export async function safeEncrypt(
  sb: SupabaseClient,
  plainValue: string,
  context: string
): Promise<string> {
  if (!plainValue || plainValue.trim() === "") {
    throw new Error(`${context}: valor vazio para criptografar`);
  }

  const encryptionKey = Deno.env.get("ENCRYPTION_KEY")?.trim();
  if (!encryptionKey) {
    throw new EncryptionKeyNotConfiguredError();
  }

  const { data, error } = await sb.rpc("encrypt_api_key_with_key", {
    plain_key: plainValue,
    encryption_key: encryptionKey,
  });

  if (error) {
    console.error(JSON.stringify({
      origin: context,
      error: "encryption_failed",
      dbError: error.message,
      ts: new Date().toISOString(),
    }));
    throw new Error(`Falha ao criptografar credencial: ${error.message}`);
  }

  if (!data) {
    throw new Error(`${context}: criptografia retornou null`);
  }

  return data as string;
}

export async function safeDecrypt(
  sb: SupabaseClient,
  encryptedValue: string,
  context: string
): Promise<string> {
  if (!encryptedValue || encryptedValue.trim() === "") {
    console.error(JSON.stringify({
      origin: context,
      error: "empty_encrypted_value",
      ts: new Date().toISOString(),
    }));
    throw new DecryptionFailedError(context);
  }

  const encryptionKey = Deno.env.get("ENCRYPTION_KEY")?.trim();
  if (!encryptionKey) {
    console.error(JSON.stringify({
      origin: context,
      error: "encryption_key_not_configured",
      configured: false,
      ts: new Date().toISOString(),
    }));
    throw new EncryptionKeyNotConfiguredError();
  }

  try {
    const { data, error } = await sb.rpc("decrypt_api_key_with_key", {
      encrypted_key: encryptedValue,
      decryption_key: encryptionKey,
    });

    if (error) {
      console.error(JSON.stringify({
        origin: context,
        error: "credential_decryption_failed",
        configured: true,
        decrypted: false,
        dbError: error.message,
        ts: new Date().toISOString(),
      }));
      throw new DecryptionFailedError(context);
    }

    if (!data) {
      console.error(JSON.stringify({
        origin: context,
        error: "credential_decryption_returned_null",
        configured: true,
        decrypted: false,
        ts: new Date().toISOString(),
      }));
      throw new DecryptionFailedError(context);
    }

    return data as string;
  } catch (err) {
    if (
      err instanceof EncryptionKeyNotConfiguredError ||
      err instanceof DecryptionFailedError
    ) {
      throw err;
    }

    console.error(JSON.stringify({
      origin: context,
      error: "unexpected_decryption_error",
      message: err instanceof Error ? err.message : String(err),
      ts: new Date().toISOString(),
    }));
    throw new DecryptionFailedError(context);
  }
}
