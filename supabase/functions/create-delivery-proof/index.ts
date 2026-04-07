import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("create-delivery-proof", async (req) => {
  const body = await req.json();
  const { interaction_id, document_id, channel, delivery_status, delivery_timestamp, provider_message_id, provider_delivery_receipt, read_timestamp, recipient_identifier, proof_type, content_sent, company_id } = body;

  if (!interaction_id || !channel || !delivery_status || !recipient_identifier || !proof_type || !company_id) {
    return errorResponse("Missing required fields", 400);
  }

  const supabase = adminClient();

  const strongProofs = ["registered_mail_ar", "in_person_signature"];
  const moderateProofs = ["provider_webhook_read", "read_receipt_email"];
  let legalValidity = "weak";
  if (strongProofs.includes(proof_type)) legalValidity = "strong";
  else if (moderateProofs.includes(proof_type)) legalValidity = "moderate";

  const contentForHash = `${content_sent || ""}|${delivery_timestamp || new Date().toISOString()}|${recipient_identifier}`;
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(contentForHash));
  const contentHash = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");

  let maskedRecipient = recipient_identifier;
  if (recipient_identifier.includes("@")) {
    const [local, domain] = recipient_identifier.split("@");
    maskedRecipient = `${local.substring(0, 2)}***@${domain}`;
  } else if (recipient_identifier.length > 6) {
    maskedRecipient = `${recipient_identifier.substring(0, 3)}***${recipient_identifier.slice(-2)}`;
  }

  const { data: proof, error } = await supabase.from("delivery_proofs").insert({
    interaction_id, document_id: document_id || null, channel, delivery_status,
    delivery_timestamp: delivery_timestamp || new Date().toISOString(),
    provider_message_id: provider_message_id || null, provider_delivery_receipt: provider_delivery_receipt || null,
    read_timestamp: read_timestamp || null, recipient_identifier: maskedRecipient,
    proof_type, legal_validity: legalValidity, content_hash: contentHash, company_id,
  }).select().single();

  if (error) throw error;

  await supabase.from("audit_logs").insert({
    entity_type: "delivery_proof", entity_id: proof.id, action: "proof.created",
    action_description: `Delivery proof created: ${proof_type} via ${channel} (${legalValidity} validity)`,
    actor_type: "system", source: "create-delivery-proof", criticality: legalValidity === "strong" ? "medium" : "low",
  });

  return okResponse({ success: true, proof });
}));
