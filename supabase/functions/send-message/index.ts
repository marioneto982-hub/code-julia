import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import {
  assertTenantOwnership,
  getCallerContext,
  resolveEdgeTenantId,
  isTenantResolutionFailure,
} from "../_shared/auth.ts";

// ── Z-API helpers ──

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

function formatPhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (!digits.startsWith("55")) digits = "55" + digits;
  return digits;
}

async function checkPhoneExists(phone: string): Promise<boolean> {
  const url = `${zapiBaseUrl()}/phone-exists/${phone}`;
  const res = await fetch(url, { headers: zapiHeaders() });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Z-API phone-exists failed [${res.status}]: ${body}`);
  }
  const data = await res.json();
  return data.exists === true;
}

async function sendText(phone: string, message: string): Promise<{ success: boolean; zapiResponse: unknown }> {
  const url = `${zapiBaseUrl()}/send-text`;
  const res = await fetch(url, {
    method: "POST",
    headers: zapiHeaders(),
    body: JSON.stringify({ phone, message }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Z-API send-text failed [${res.status}]: ${JSON.stringify(data)}`);
  return { success: true, zapiResponse: data };
}

async function getStatus(): Promise<unknown> {
  const url = `${zapiBaseUrl()}/status`;
  const res = await fetch(url, { headers: zapiHeaders() });
  return res.json();
}

// ── Log to integration_logs ──

async function logIntegration(
  tenantId: string,
  params: {
    method: string;
    status: string;
    httpStatus?: number;
    durationMs?: number;
    request?: unknown;
    response?: unknown;
    errorMessage?: string;
    caseId?: string;
    debtorId?: string;
  },
) {
  const sb = adminClient();
  await sb.from("integration_logs").insert({
    tenant_id: tenantId,
    integration_type: "messaging_whatsapp",
    adapter_used: "zapi",
    is_mock: false,
    method_called: params.method,
    status: params.status,
    http_status_code: params.httpStatus ?? null,
    duration_ms: params.durationMs ?? null,
    request_payload: params.request as any,
    response_payload: params.response as any,
    error_message: params.errorMessage ?? null,
    case_id: params.caseId ?? null,
    debtor_id: params.debtorId ?? null,
    triggered_by_type: "system",
    retry_count: 0,
    max_retries: 0,
  });
}

// ── Main handler ──

serve(guardedHandler("send-message", async (req) => {
  const body = await req.json();
  const { action } = body;

  // ── Status check ──
  if (action === "status") {
    const status = await getStatus();
    return okResponse({ status });
  }

  // ── Send single message ──
  if (action === "send") {
    const { phone: rawPhone, message, case_id, debtor_id, channel, tenant_id: bodyTenantId } = body;

    if (!rawPhone || !message) {
      return errorResponse("Missing phone or message");
    }

    const sbAuth = adminClient();
    const resolved = await resolveEdgeTenantId(req, sbAuth, bodyTenantId);
    if (isTenantResolutionFailure(resolved)) {
      return errorResponse(resolved.error, resolved.status);
    }
    const tenant_id = resolved.tenantId;

    if (case_id) {
      const { data: cRow } = await sbAuth
        .from("collection_cases")
        .select("tenant_id")
        .eq("id", case_id)
        .maybeSingle();
      if (!cRow) return errorResponse("Case not found", 404);
      const oErr = assertTenantOwnership(cRow.tenant_id, tenant_id, "caso");
      if (oErr) return errorResponse(oErr.error, oErr.status);
    }

    if (channel && channel !== "whatsapp") {
      return errorResponse("Only whatsapp channel supported");
    }

    const phone = formatPhone(rawPhone);
    const start = Date.now();

    // Check if number exists on WhatsApp
    let exists = false;
    try {
      exists = await checkPhoneExists(phone);
    } catch (err) {
      const dur = Date.now() - start;
      await logIntegration(tenant_id, {
        method: "phone-exists",
        status: "failed",
        durationMs: dur,
        request: { phone },
        errorMessage: err instanceof Error ? err.message : String(err),
        caseId: case_id,
        debtorId: debtor_id,
      });
      return errorResponse("phone_check_failed", 502);
    }

    if (!exists) {
      const dur = Date.now() - start;
      await logIntegration(tenant_id, {
        method: "send-text",
        status: "failed",
        durationMs: dur,
        request: { phone, message_preview: message.substring(0, 100) },
        errorMessage: "number_not_on_whatsapp",
        caseId: case_id,
        debtorId: debtor_id,
      });
      return okResponse({ success: false, reason: "number_not_on_whatsapp", phone });
    }

    // Send the message
    try {
      const result = await sendText(phone, message);
      const dur = Date.now() - start;
      await logIntegration(tenant_id, {
        method: "send-text",
        status: "success",
        httpStatus: 200,
        durationMs: dur,
        request: { phone, message_preview: message.substring(0, 100) },
        response: result.zapiResponse,
        caseId: case_id,
        debtorId: debtor_id,
      });
      return okResponse({ success: true, phone });
    } catch (err) {
      const dur = Date.now() - start;
      await logIntegration(tenant_id, {
        method: "send-text",
        status: "failed",
        durationMs: dur,
        request: { phone, message_preview: message.substring(0, 100) },
        errorMessage: err instanceof Error ? err.message : String(err),
        caseId: case_id,
        debtorId: debtor_id,
      });
      return errorResponse("send_failed", 502);
    }
  }

  // ── Mass dispatch ──
  if (action === "mass_dispatch") {
    const { campaign_id } = body;
    if (!campaign_id) {
      return errorResponse("Missing campaign_id");
    }

    const sb = adminClient();

    // ── Security: derive tenant identity from JWT, never trust body ──
    const caller = await getCallerContext(req, sb);
    if (!caller.ok) return errorResponse(caller.error, caller.status);
    const tenant_id = caller.tenantId;

    const { data: campaign, error: cErr } = await sb
      .from("mass_dispatch_campaigns")
      .select("*")
      .eq("id", campaign_id)
      .eq("tenant_id", tenant_id)   // ← ownership enforced
      .single();
    if (cErr || !campaign) {
      return errorResponse("Campaign not found", 404);
    }

    const { data: logs } = await sb
      .from("mass_dispatch_logs")
      .select("*")
      .eq("campaign_id", campaign_id)
      .eq("tenant_id", tenant_id)   // ← ownership enforced
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (!logs || logs.length === 0) {
      await sb.from("mass_dispatch_campaigns").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", campaign_id);
      return okResponse({ success: true, sent: 0, message: "No pending recipients" });
    }

    // Check time window (8h-20h Brazil time)
    const now = new Date();
    const brHour = new Date(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" })).getHours();
    if (brHour < 8 || brHour >= 20) {
      return errorResponse("Outside allowed hours (8h-20h)");
    }

    await sb.from("mass_dispatch_campaigns").update({ status: "running", started_at: new Date().toISOString() }).eq("id", campaign_id);

    let sentCount = 0;
    let failedCount = 0;
    let blockedCount = 0;
    const dailyLimit = campaign.daily_limit || 10;
    const intervalMs = (campaign.interval_seconds || 30) * 1000;

    for (const log of logs) {
      if (sentCount >= dailyLimit) {
        await sb.from("mass_dispatch_logs").update({ status: "blocked", failure_reason: "daily_limit_reached" }).eq("id", log.id);
        blockedCount++;
        continue;
      }

      if (!log.phone) {
        await sb.from("mass_dispatch_logs").update({ status: "failed", failure_reason: "no_phone" }).eq("id", log.id);
        failedCount++;
        continue;
      }

      // Check opt-out
      const { data: blocks } = await sb
        .from("automation_blocks")
        .select("id")
        .eq("tenant_id", tenant_id)
        .eq("target_id", log.debtor_id)
        .is("removed_at", null)
        .limit(1);

      if (blocks && blocks.length > 0) {
        await sb.from("mass_dispatch_logs").update({ status: "blocked", failure_reason: "opted_out" }).eq("id", log.id);
        blockedCount++;
        continue;
      }

      const phone = formatPhone(log.phone);
      const start = Date.now();

      try {
        const exists = await checkPhoneExists(phone);
        if (!exists) {
          await sb.from("mass_dispatch_logs").update({
            status: "failed",
            failure_reason: "number_not_on_whatsapp",
            sent_at: new Date().toISOString(),
          }).eq("id", log.id);
          failedCount++;
          await logIntegration(tenant_id, {
            method: "send-text",
            status: "failed",
            durationMs: Date.now() - start,
            request: { phone },
            errorMessage: "number_not_on_whatsapp",
            debtorId: log.debtor_id,
            caseId: log.case_id,
          });
        } else {
          await sendText(phone, log.message_sent || "");
          await sb.from("mass_dispatch_logs").update({
            status: "sent",
            sent_at: new Date().toISOString(),
          }).eq("id", log.id);
          sentCount++;
          await logIntegration(tenant_id, {
            method: "send-text",
            status: "success",
            httpStatus: 200,
            durationMs: Date.now() - start,
            request: { phone, message_preview: (log.message_sent || "").substring(0, 100) },
            debtorId: log.debtor_id,
            caseId: log.case_id,
          });
        }
      } catch (err) {
        await sb.from("mass_dispatch_logs").update({
          status: "failed",
          failure_reason: err instanceof Error ? err.message : String(err),
          sent_at: new Date().toISOString(),
        }).eq("id", log.id);
        failedCount++;
      }

      if (sentCount < logs.length - 1) {
        await new Promise((r) => setTimeout(r, intervalMs));
      }
    }

    await sb.from("mass_dispatch_campaigns").update({
      status: "completed",
      completed_at: new Date().toISOString(),
      sent_count: (campaign.sent_count || 0) + sentCount,
      failed_count: (campaign.failed_count || 0) + failedCount,
      blocked_count: (campaign.blocked_count || 0) + blockedCount,
    }).eq("id", campaign_id);

    return okResponse({ success: true, sent: sentCount, failed: failedCount, blocked: blockedCount });
  }

  return errorResponse("Unknown action");
}));
