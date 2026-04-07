/**
 * save-payment-credentials — Criptografa e salva credenciais de gateway/integração.
 *
 * Resolve: Supabase Cloud não permite GUCs customizados; encrypt_api_key (RPC antiga)
 * usa current_setting('app.encryption_key') que retorna NULL.
 * Agora a ENCRYPTION_KEY vem do env (Edge Function secrets) e passa como parâmetro.
 *
 * Contrato HTTP: sempre status 200 + JSON { ok, error?, code? }.
 * Ações:
 *   - "save_asaas": salva API Key do Asaas em tenant_payment_config
 *   - "save_zapsign": salva Token ZapSign em tenant_zapsign_config
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";
import { safeEncrypt, safeDecrypt, EncryptionKeyNotConfiguredError } from "../_shared/crypto.ts";
import { getCallerContext } from "../_shared/auth.ts";

const FN = "save-payment-credentials";

function fail(msg: string, code: number) {
  return okResponse({ ok: false, error: msg, code });
}

function success(payload: Record<string, unknown>) {
  return okResponse({ ok: true, ...payload });
}

serve(guardedHandler(FN, async (req) => {
  try {
    if (req.method !== "POST") return fail("Método não permitido", 405);

    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return fail("JSON inválido", 400); }

    const action = body.action as string | undefined;
    if (!action) return fail("action obrigatório", 400);

    const sb = adminClient();
    const caller = await getCallerContext(req, sb);
    if (!caller.ok) return fail(caller.error, caller.status);
    const { tenantId } = caller;

    if (action === "save_asaas") {
      const apiKey = body.api_key as string | undefined;
      const ambiente = body.ambiente as string || "sandbox";
      const webhookSecret = body.webhook_secret as string || "";
      const existingId = body.existing_id as string | undefined;

      if (!apiKey && !existingId) return fail("api_key obrigatória para primeiro cadastro", 400);

      const payload: Record<string, unknown> = {
        tenant_id: tenantId,
        gateway: "asaas",
        ambiente,
        webhook_secret: webhookSecret,
        ativo: true,
        atualizado_em: new Date().toISOString(),
      };

      if (apiKey) {
        payload.api_key_encrypted = await safeEncrypt(sb, apiKey, `${FN}:asaas`);
        // Garante que o ciphertext é legível com a mesma ENCRYPTION_KEY usada em emit-case-charge / generate-payment.
        try {
          await safeDecrypt(sb, payload.api_key_encrypted as string, `${FN}:asaas-roundtrip`);
        } catch {
          return fail(
            "A chave salva não passou na validação de criptografia. Confira se ENCRYPTION_KEY nos secrets da Edge Function é a chave correta e tente novamente.",
            500,
          );
        }
      }

      if (existingId) {
        const { data: updatedRows, error } = await sb
          .from("tenant_payment_config")
          .update(payload)
          .eq("id", existingId)
          .eq("tenant_id", tenantId)
          .select("id");
        if (error) return fail(error.message, 500);
        if (!updatedRows?.length) {
          return fail(
            "Nenhuma configuração foi atualizada (id inexistente ou outro tenant). Recarregue a página e tente de novo.",
            409,
          );
        }
      } else {
        payload.criado_em = new Date().toISOString();
        const { data: inserted, error } = await sb
          .from("tenant_payment_config")
          .insert(payload)
          .select("id")
          .maybeSingle();
        if (error) return fail(error.message, 500);
        if (!inserted?.id) {
          return fail("Insert não retornou registro. Verifique duplicidade tenant+gateway.", 500);
        }
      }

      return success({
        saved: "asaas",
        diag: {
          tenantId,
          existingId: existingId ?? null,
          hadApiKey: !!apiKey,
          ambiente,
          encryptedLen: apiKey ? String(payload.api_key_encrypted).length : null,
        },
      });
    }

    if (action === "save_zapsign") {
      const token = body.token as string | undefined;
      const emailEmpresa = body.email_empresa as string || "";
      const nomeEmpresa = body.nome_empresa as string || "";
      const existingId = body.existing_id as string | undefined;

      if (!token && !existingId) return fail("token obrigatório para primeiro cadastro", 400);

      const payload: Record<string, unknown> = {
        tenant_id: tenantId,
        email_empresa: emailEmpresa,
        nome_empresa: nomeEmpresa,
        ativo: true,
        atualizado_em: new Date().toISOString(),
      };

      if (token) {
        payload.token_encrypted = await safeEncrypt(sb, token, `${FN}:zapsign`);
        try {
          await safeDecrypt(sb, payload.token_encrypted as string, `${FN}:zapsign-roundtrip`);
        } catch {
          return fail(
            "O token salvo não passou na validação de criptografia. Confira ENCRYPTION_KEY nos secrets.",
            500,
          );
        }
      }

      if (existingId) {
        const { error } = await sb
          .from("tenant_zapsign_config")
          .update(payload)
          .eq("id", existingId)
          .eq("tenant_id", tenantId);
        if (error) return fail(error.message, 500);
      } else {
        payload.criado_em = new Date().toISOString();
        const { error } = await sb
          .from("tenant_zapsign_config")
          .insert(payload);
        if (error) return fail(error.message, 500);
      }

      return success({ saved: "zapsign" });
    }

    if (action === "get_anthropic_status") {
      const { data } = await sb
        .from("tenant_ai_config")
        .select("id, model, ativo, atualizado_em, api_key_encrypted")
        .eq("tenant_id", tenantId)
        .eq("provider", "anthropic")
        .eq("ativo", true)
        .maybeSingle();

      return success({
        configured: !!data?.api_key_encrypted,
        model: data?.model ?? null,
        updatedAt: data?.atualizado_em ?? null,
        existingId: data?.id ?? null,
      });
    }

    if (action === "save_anthropic") {
      const apiKey = body.api_key as string | undefined;
      const model = (body.model as string | undefined) || "claude-sonnet-4-20250514";
      const existingId = body.existing_id as string | undefined;

      if (!apiKey && !existingId) return fail("api_key obrigatória para primeiro cadastro", 400);

      // Basic format validation: Anthropic keys start with "sk-ant-"
      if (apiKey && !apiKey.startsWith("sk-ant-")) {
        return fail("Formato inválido. Chaves Anthropic começam com sk-ant-", 400);
      }

      const payload: Record<string, unknown> = {
        tenant_id: tenantId,
        provider: "anthropic",
        model,
        ativo: true,
        atualizado_em: new Date().toISOString(),
      };

      if (apiKey) {
        payload.api_key_encrypted = await safeEncrypt(sb, apiKey, `${FN}:anthropic`);
        try {
          await safeDecrypt(sb, payload.api_key_encrypted as string, `${FN}:anthropic-roundtrip`);
        } catch (decryptErr) {
          console.error(JSON.stringify({
            origin: `${FN}:anthropic-roundtrip`,
            error: "roundtrip_decrypt_failed",
            detail: decryptErr instanceof Error ? decryptErr.message : String(decryptErr),
            ts: new Date().toISOString(),
          }));
          return fail(
            "A chave salva não passou na validação de criptografia. Confira se ENCRYPTION_KEY nos secrets da Edge Function é a chave correta e tente novamente.",
            500,
          );
        }
      }

      if (existingId) {
        const { data: updatedRows, error } = await sb
          .from("tenant_ai_config")
          .update(payload)
          .eq("id", existingId)
          .eq("tenant_id", tenantId)
          .select("id");
        if (error) return fail(error.message, 500);
        if (!updatedRows?.length) {
          return fail(
            "Nenhuma configuração foi atualizada (id inexistente ou outro tenant).",
            409,
          );
        }
      } else {
        payload.criado_em = new Date().toISOString();
        const { error } = await sb
          .from("tenant_ai_config")
          .upsert(payload, { onConflict: "tenant_id,provider" });
        if (error) return fail(error.message, 500);
      }

      return success({ saved: "anthropic", model });
    }

    if (action === "test_anthropic") {
      const apiKey = body.api_key as string | undefined;
      const model = (body.model as string | undefined) || "claude-sonnet-4-20250514";

      // Resolve which key to test: provided key, or saved key from DB
      let keyToTest: string | null = null;
      if (apiKey) {
        keyToTest = apiKey;
      } else {
        const { data: aiCfg } = await sb
          .from("tenant_ai_config")
          .select("api_key_encrypted")
          .eq("tenant_id", tenantId)
          .eq("provider", "anthropic")
          .eq("ativo", true)
          .maybeSingle();
        if (aiCfg?.api_key_encrypted) {
          keyToTest = await safeDecrypt(sb, aiCfg.api_key_encrypted, `${FN}:test-anthropic`);
        }
      }

      // Fall back to env var
      if (!keyToTest) {
        keyToTest = Deno.env.get("ANTHROPIC_API_KEY") ?? null;
      }

      if (!keyToTest) return fail("Nenhuma chave configurada para testar", 400);

      try {
        const testResp = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "x-api-key": keyToTest,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            model,
            max_tokens: 16,
            messages: [{ role: "user", content: "ping" }],
          }),
        });
        if (!testResp.ok) {
          const errText = await testResp.text();
          return success({ test_passed: false, http_status: testResp.status, detail: errText.slice(0, 200) });
        }
        return success({ test_passed: true, model });
      } catch (fetchErr) {
        return success({ test_passed: false, detail: fetchErr instanceof Error ? fetchErr.message : String(fetchErr) });
      }
    }

    return fail(`Ação desconhecida: ${action}`, 400);
  } catch (e) {
    if (e instanceof EncryptionKeyNotConfiguredError) {
      return fail("ENCRYPTION_KEY não configurada nos secrets da Edge Function", 503);
    }
    const msg = e instanceof Error ? e.message : String(e);
    return fail(msg, 500);
  }
}));
