import {
  guardedHandler,
  adminClient,
  okResponse,
  errorResponse,
  validateInputs,
} from "../_shared/guardrails.ts";

/**
 * ENQUEUE-INBOUND-MESSAGE
 * 
 * Called by inbound webhooks (Z-API, etc.) to insert a message
 * into message_queue as "pending" then trigger processing.
 * 
 * Deduplication is handled by the unique index on (tenant_id, message_id).
 */

Deno.serve(guardedHandler("enqueue-inbound-message", async (req) => {
  const sb = adminClient();
  const body = await req.json();

  // Validate required fields
  const validationError = validateInputs(body, [
    { field: "tenant_id", required: true, type: "string" },
    { field: "debtor_id", required: true, type: "string" },
    { field: "message_content", required: true, type: "string" },
  ]);

  if (validationError) {
    return errorResponse(validationError);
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

  // Insert into queue (dedup via unique index on tenant_id + message_id)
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
    })
    .select("id")
    .maybeSingle();

  // Duplicate message_id → skip silently
  if (insertError?.code === "23505") {
    return okResponse({ enqueued: false, reason: "duplicate_message" });
  }

  if (insertError) {
    return errorResponse("Failed to enqueue: " + insertError.message, 500);
  }

  // Trigger immediate processing for this debtor (await so a falha explícita seja observável; cron cobre retries)
  try {
    await sb.functions.invoke("process-message-queue", {
      body: { debtor_id },
    });
  } catch (_) {
    // Best effort - cron will pick it up anyway
  }

  return okResponse({ enqueued: true, queue_id: queued?.id });
}));
