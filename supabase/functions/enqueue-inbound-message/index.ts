import {
  guardedHandler,
  adminClient,
  okResponse,
  errorResponse,
  validateInputs,
  isAuthorizedZapiInboundWebhook,
} from "../_shared/guardrails.ts";

/**
 * ENQUEUE-INBOUND-MESSAGE — v2 (delay + timer reset)
 *
 * Inserts a message into message_queue with scheduled_at = NOW() + 60s.
 * If the debtor already has pending messages, resets ALL their timers
 * to NOW() + 60s (grouping: wait until 60s of silence).
 *
 * Does NOT trigger immediate processing — the cron handles it.
 */

const DELAY_MS = 60_000; // 60 seconds

Deno.serve(guardedHandler("enqueue-inbound-message", async (req) => {
  const sb = adminClient();

  // ── AUTH (webhook externo — NÃO usar INTERNAL_EDGE_SECRET) ──
  if (!isAuthorizedZapiInboundWebhook(req)) {
    return errorResponse("unauthorized", 401);
  }

  const body = await req.json();

  const validationError = validateInputs(body, [
    { field: "tenant_id", required: true, type: "string" },
    { field: "debtor_id", required: true, type: "string" },
    { field: "message_content", required: true, type: "string" },
  ]);

  if (validationError) {
    return okResponse({ enqueued: false, error: validationError });
  }

  const {
    tenant_id,
    debtor_id,
    case_id,
    message_id,
    message_content,
    channel = "whatsapp",
    sender_phone,
    raw_payload,
  } = body;

  const scheduledAt = new Date(Date.now() + DELAY_MS).toISOString();

  // Insert into queue with 60s delay
  const { data: queued, error: insertError } = await sb
    .from("message_queue")
    .insert({
      tenant_id,
      debtor_id,
      case_id: case_id || null,
      message_id: message_id || null,
      message_content,
      channel,
      sender_phone: sender_phone || null,
      raw_payload: raw_payload || null,
      status: "pending",
      scheduled_at: scheduledAt,
    })
    .select("id")
    .maybeSingle();

  if (insertError?.code === "23505") {
    return okResponse({ enqueued: false, reason: "duplicate_message" });
  }

  if (insertError) {
    console.error("enqueue insert error:", insertError.message);
    return okResponse({ enqueued: false, error: "insert_failed", detail: insertError.message });
  }

  // Reset timer: update ALL pending messages for this debtor to the new scheduled_at
  await sb
    .from("message_queue")
    .update({ scheduled_at: scheduledAt })
    .eq("debtor_id", debtor_id)
    .eq("status", "pending");

  return okResponse({ enqueued: true, queue_id: queued?.id, scheduled_at: scheduledAt });
}));
