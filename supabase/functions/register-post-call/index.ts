import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(guardedHandler("register-post-call", async (req) => {
  const supabase = adminClient();

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("Missing authorization", 401);

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: authErr } = await userClient.auth.getClaims(token);
  if (authErr || !claimsData?.claims) return errorResponse("Unauthorized", 401);
  const userId = claimsData.claims.sub;

  const { callId, result, notes, followUpAt, promiseData } = await req.json();
  if (!callId || !result) return errorResponse("callId and result required", 400);

  const { data: call, error: callErr } = await supabase.from("case_calls").select("*").eq("id", callId).single();
  if (callErr || !call) return errorResponse("Call not found", 404);

  const callUpdate: Record<string, unknown> = {
    post_call_result: result,
    post_call_notes: notes || null,
    call_status: "completed",
    ended_at: call.ended_at || new Date().toISOString(),
  };
  if (followUpAt) callUpdate.follow_up_scheduled_at = followUpAt;

  const resultMap: Record<string, string> = {
    "answered_negotiated": "answered", "answered_refused": "answered",
    "answered_promise": "answered", "voicemail": "voicemail",
    "no_answer": "no_answer", "invalid_number": "invalid_number", "busy": "busy",
  };

  const { data: contact } = await supabase.from("case_contacts").insert({
    case_id: call.case_id, tenant_id: call.tenant_id, channel: "phone_call",
    direction: call.direction, contacted_at: call.started_at,
    duration_seconds: call.duration_seconds, result: resultMap[result] || "answered",
    notes: notes || null, contacted_by: userId,
  }).select("id").single();

  if (contact) callUpdate.case_contact_id = contact.id;

  await supabase.from("case_interactions").insert({
    case_id: call.case_id, tenant_id: call.tenant_id, channel: "phone",
    direction: call.direction === "outbound" ? "outbound" : "inbound",
    content: notes || `Ligação ${result}`, sender_type: "operator", sender_id: userId,
    metadata: { call_id: callId, call_sid: call.call_sid, duration: call.duration_seconds, result },
  });

  if (promiseData && promiseData.value && promiseData.date) {
    const { data: promise } = await supabase.from("case_promises").insert({
      case_id: call.case_id, tenant_id: call.tenant_id,
      promised_value: promiseData.value, promised_date: promiseData.date,
      status: "active", registered_by: userId,
      notes: `Registrada via chamada VoIP ${call.call_sid || callId}`,
    }).select("id").single();
    if (promise) callUpdate.promise_registered_id = promise.id;
  }

  if (followUpAt) {
    await supabase.from("case_tasks").insert({
      case_id: call.case_id, tenant_id: call.tenant_id,
      title: "Retorno de ligação agendado",
      description: `Follow-up de chamada. Resultado anterior: ${result}. ${notes || ""}`,
      type: "follow_up", due_at: followUpAt, assigned_to: userId,
      status: "open", created_by: userId, created_by_type: "human",
    });
  }

  await supabase.from("case_calls").update(callUpdate).eq("id", callId);
  await supabase.from("collection_cases").update({ last_contact_at: new Date().toISOString() }).eq("id", call.case_id);

  if (call.dialing_queue_id) {
    const isAnswered = ["answered_negotiated", "answered_refused", "answered_promise"].includes(result);
    const { data: queue } = await supabase.from("dialing_queues")
      .select("called_count, answered_count, no_answer_count").eq("id", call.dialing_queue_id).single();
    if (queue) {
      await supabase.from("dialing_queues").update({
        called_count: queue.called_count + 1,
        answered_count: queue.answered_count + (isAnswered ? 1 : 0),
        no_answer_count: queue.no_answer_count + (result === "no_answer" ? 1 : 0),
      }).eq("id", call.dialing_queue_id);
    }
  }

  await supabase.from("audit_logs").insert({
    tenant_id: call.tenant_id, entity_type: "call", entity_id: callId,
    action: "call.post_call_registered", action_description: `Post-call registered: ${result}`,
    actor_type: "human", user_id: userId, source: "register-post-call", criticality: "low",
  });

  return okResponse({ success: true });
}));
