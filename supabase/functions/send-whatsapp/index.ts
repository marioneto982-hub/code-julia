import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

function zapiBaseUrl(): string {
  const instanceId = Deno.env.get("ZAPI_INSTANCE_ID");
  const token = Deno.env.get("ZAPI_TOKEN");
  if (!instanceId || !token) throw new Error("ZAPI credentials not configured");
  return `https://api.z-api.io/instances/${instanceId}/token/${token}`;
}

function zapiHeaders(): Record<string, string> {
  const clientToken = Deno.env.get("ZAPI_CLIENT_TOKEN");
  if (!clientToken) throw new Error("ZAPI_CLIENT_TOKEN not configured");
  return { "Client-Token": clientToken, "Content-Type": "application/json" };
}

function sanitizePhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (!digits.startsWith("55")) digits = "55" + digits;
  return digits;
}

function validatePhone(phone: string): boolean {
  return /^55\d{10,11}$/.test(phone);
}

async function getUserFromAuth(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!anonKey) return null;

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const token = authHeader.replace("Bearer ", "");
  const { data, error } = await sb.auth.getClaims(token);
  if (error || !data?.claims) return null;
  return { id: data.claims.sub as string };
}

serve(guardedHandler("send-whatsapp", async (req) => {
  // Authenticate user
  const authUser = await getUserFromAuth(req);
  if (!authUser) {
    return errorResponse("Unauthorized", 401);
  }

  const body = await req.json();
  const { phone: rawPhone, message, case_id, debtor_id, action } = body;

  // ── Status check ──
  if (action === "status") {
    try {
      const url = `${zapiBaseUrl()}/status`;
      const res = await fetch(url, { headers: zapiHeaders() });
      const data = await res.json();
      return okResponse({ success: true, status: data });
    } catch {
      return okResponse({ ok: false, note: "internal_error_handled", error: "Serviço de WhatsApp temporariamente indisponível." });
    }
  }

  // ── Send message ──
  if (!rawPhone || !message) {
    return errorResponse("Telefone e mensagem são obrigatórios.");
  }

  const phone = sanitizePhone(rawPhone);

  if (!validatePhone(phone)) {
    return errorResponse("Número de telefone inválido. Use formato com DDD.");
  }

  const sb = adminClient();
  const start = Date.now();

  // Get user's tenant_id
  const { data: profileData } = await sb
    .from("profiles")
    .select("tenant_id")
    .eq("user_id", authUser.id)
    .maybeSingle();

  const tenantId = profileData?.tenant_id;

  // Send via Z-API
  try {
    const zapiUrl = `${zapiBaseUrl()}/send-text`;
    const zapiRes = await fetch(zapiUrl, {
      method: "POST",
      headers: zapiHeaders(),
      body: JSON.stringify({ phone, message }),
    });

    const zapiData = await zapiRes.json();
    const durationMs = Date.now() - start;

    if (!zapiRes.ok) {
      let friendlyError = "Falha ao enviar mensagem. Tente novamente.";
      const status = zapiRes.status;
      if (status === 429) friendlyError = "Muitas mensagens enviadas. Aguarde antes de tentar novamente.";
      else if (status === 401 || status === 403) friendlyError = "WhatsApp desconectado. Verifique a instância.";

      await sb.from("communication_logs").insert({
        case_id: case_id || null,
        debtor_id: debtor_id || null,
        tenant_id: tenantId,
        channel: "whatsapp",
        phone,
        message,
        status: "failed",
        error_message: zapiData?.message || JSON.stringify(zapiData),
        sent_by: authUser.id,
        sent_at: new Date().toISOString(),
      });

      if (tenantId) {
        await sb.from("integration_logs").insert({
          tenant_id: tenantId,
          integration_type: "messaging_whatsapp",
          adapter_used: "zapi",
          is_mock: false,
          method_called: "send-text",
          status: "failed",
          http_status_code: status,
          duration_ms: durationMs,
          request_payload: { phone, message_preview: message.substring(0, 100) } as any,
          response_payload: zapiData as any,
          error_message: zapiData?.message || "Z-API error",
          case_id: case_id || null,
          debtor_id: debtor_id || null,
          triggered_by_type: "user",
          retry_count: 0,
          max_retries: 0,
        });
      }

      return okResponse({ ok: false, note: "internal_error_handled", error: friendlyError });
    }

    // Success
    const messageId = zapiData?.messageId || zapiData?.id || null;

    await sb.from("communication_logs").insert({
      case_id: case_id || null,
      debtor_id: debtor_id || null,
      tenant_id: tenantId,
      channel: "whatsapp",
      phone,
      message,
      status: "sent",
      message_id: messageId,
      sent_by: authUser.id,
      sent_at: new Date().toISOString(),
    });

    if (tenantId) {
      await sb.from("integration_logs").insert({
        tenant_id: tenantId,
        integration_type: "messaging_whatsapp",
        adapter_used: "zapi",
        is_mock: false,
        method_called: "send-text",
        status: "success",
        http_status_code: 200,
        duration_ms: durationMs,
        request_payload: { phone, message_preview: message.substring(0, 100) } as any,
        response_payload: zapiData as any,
        case_id: case_id || null,
        debtor_id: debtor_id || null,
        triggered_by_type: "user",
        retry_count: 0,
        max_retries: 0,
      });
    }

    if (case_id) {
      await sb
        .from("collection_cases")
        .update({ last_contact_at: new Date().toISOString() })
        .eq("id", case_id);
    }

    return okResponse({ success: true, message_id: messageId });
  } catch (err) {
    const durationMs = Date.now() - start;

    await sb.from("communication_logs").insert({
      case_id: case_id || null,
      debtor_id: debtor_id || null,
      tenant_id: tenantId,
      channel: "whatsapp",
      phone,
      message,
      status: "failed",
      error_message: err instanceof Error ? err.message : String(err),
      sent_by: authUser.id,
      sent_at: new Date().toISOString(),
    });

    const isConnectionError =
      err instanceof Error &&
      (err.message.includes("fetch") || err.message.includes("connect"));

    return okResponse({
      ok: false,
      note: "internal_error_handled",
      error: isConnectionError
        ? "Serviço de WhatsApp temporariamente indisponível."
        : "Falha ao enviar mensagem. Tente novamente.",
    });
  }
}));
