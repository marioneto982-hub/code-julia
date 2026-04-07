import { guardedHandler, adminClient, okResponse, errorResponse, isAuthorizedInternal } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("voip-webhook", async (req) => {
  // ── AUTH ──
  if (!isAuthorizedInternal(req)) {
    return okResponse({ ok: false, error: "unauthorized" });
  }

  const supabase = adminClient();

  const payload = await req.json();
  const { callSid, event, duration, recordingUrl } = payload;

  if (!callSid || !event) {
    return okResponse({ ok: false, error: "callSid and event required" });
  }

  // Find call by call_sid
  const { data: call } = await supabase
    .from("case_calls")
    .select("id, case_id, tenant_id, call_status")
    .eq("call_sid", callSid)
    .single();

  if (!call) {
    return okResponse({ ok: false, error: "call_not_found" });
  }

  const updates: Record<string, unknown> = {};

  switch (event) {
    case "call.ringing":
      updates.call_status = "ringing";
      break;
    case "call.answered":
      updates.call_status = "in_progress";
      updates.answered_at = new Date().toISOString();
      break;
    case "call.completed":
      updates.call_status = "completed";
      updates.ended_at = new Date().toISOString();
      if (duration) updates.duration_seconds = duration;
      break;
    case "call.no_answer":
      updates.call_status = "no_answer";
      updates.ended_at = new Date().toISOString();
      break;
    case "call.busy":
      updates.call_status = "busy";
      updates.ended_at = new Date().toISOString();
      break;
    case "call.failed":
      updates.call_status = "failed";
      updates.ended_at = new Date().toISOString();
      break;
    case "recording.ready":
      if (recordingUrl) {
        updates.recording_url = recordingUrl;
        updates.recording_path = `recordings/${call.tenant_id}/${call.case_id}/${callSid}.mp3`;
      }
      break;
    default:
      break;
  }

  if (Object.keys(updates).length > 0) {
    await supabase.from("case_calls").update(updates).eq("id", call.id);
  }

  // Log event
  await supabase.from("integration_logs").insert({
    tenant_id: call.tenant_id,
    integration_type: "voip",
    direction: "inbound",
    endpoint: "voip-webhook",
    status: "success",
    request_payload: { event, callSid },
    response_payload: updates,
  });

  return okResponse({ received: true });
}));
