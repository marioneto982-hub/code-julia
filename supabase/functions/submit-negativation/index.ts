import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

async function mockSubmit(payload: any) {
  await new Promise((r) => setTimeout(r, 200));
  return { success: true, provider_reference_id: "MOCK-NEG-" + crypto.randomUUID().slice(0, 8), status: "submitted", message: "Mock negativation submitted successfully" };
}
async function mockRemove(refId: string) {
  await new Promise((r) => setTimeout(r, 150));
  return { success: true, message: "Mock negativation removed" };
}
async function mockCheckStatus(refId: string) {
  return { status: "active", updated_at: new Date().toISOString() };
}

Deno.serve(guardedHandler("submit-negativation", async (req) => {
  const supabase = adminClient();
  const { negativation_id, action } = await req.json();

  const { data: record, error: recErr } = await supabase.from("negativation_records").select("*").eq("id", negativation_id).single();
  if (recErr || !record) return errorResponse("Registro não encontrado", 404);

  const provider = record.provider || "mock";
  let result: any;

  if (action === "submit") {
    if (!["approved"].includes(record.status)) return errorResponse("Status inválido para submissão", 400);
    const payload = { debtor_document: record.debtor_id, debt_value: record.debt_value, debt_due_date: record.debt_due_date, debt_origin_date: record.debt_origin_date };
    result = provider === "mock" || Deno.env.get("APP_ENV") === "staging" ? await mockSubmit(payload) : await mockSubmit(payload);

    await supabase.from("negativation_records").update({
      status: "submitted", submitted_at: new Date().toISOString(),
      provider_reference_id: result.provider_reference_id, provider_submission_payload: payload, provider_response: result,
    }).eq("id", negativation_id);

    await supabase.from("negativation_protest_events").insert({
      reference_type: "negativation", reference_id: negativation_id, event_type: "submitted",
      description: `Negativação submetida ao provedor ${provider}`, previous_status: record.status,
      new_status: "submitted", performer_type: "system", tenant_id: record.tenant_id,
      metadata: { provider, provider_reference_id: result.provider_reference_id },
    });
    await supabase.from("audit_logs").insert({
      tenant_id: record.tenant_id, entity_type: "negativation", entity_id: negativation_id,
      action: "negativation.submitted", action_description: `Negativação ${record.negativation_number} submetida ao ${provider}`,
      actor_type: "system", source: "edge_function", criticality: "critical",
      case_id: record.case_id, debtor_id: record.debtor_id,
    });

  } else if (action === "remove") {
    if (record.status !== "active" && record.status !== "payment_received") return errorResponse("Negativação não está ativa", 400);
    result = provider === "mock" || Deno.env.get("APP_ENV") === "staging" ? await mockRemove(record.provider_reference_id) : await mockRemove(record.provider_reference_id);

    await supabase.from("negativation_records").update({ status: "removed", removed_at: new Date().toISOString() }).eq("id", negativation_id);
    await supabase.from("negativation_protest_events").insert({
      reference_type: "negativation", reference_id: negativation_id, event_type: "removed",
      description: "Negativação removida após pagamento confirmado", previous_status: record.status,
      new_status: "removed", performer_type: "system", tenant_id: record.tenant_id,
    });
    await supabase.from("audit_logs").insert({
      tenant_id: record.tenant_id, entity_type: "negativation", entity_id: negativation_id,
      action: "negativation.removed", action_description: `Negativação ${record.negativation_number} removida`,
      actor_type: "system", source: "edge_function", criticality: "critical",
      case_id: record.case_id, debtor_id: record.debtor_id,
    });

  } else if (action === "check_status") {
    result = provider === "mock" || Deno.env.get("APP_ENV") === "staging" ? await mockCheckStatus(record.provider_reference_id) : await mockCheckStatus(record.provider_reference_id);

    if (result.status === "active" && record.status === "submitted") {
      await supabase.from("negativation_records").update({
        status: "active", activated_at: new Date().toISOString(),
        expiration_date: new Date(Date.now() + 5 * 365.25 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
      }).eq("id", negativation_id);
      await supabase.from("negativation_protest_events").insert({
        reference_type: "negativation", reference_id: negativation_id, event_type: "activated",
        description: "Negativação ativada pelo provedor", previous_status: "submitted",
        new_status: "active", performer_type: "provider", tenant_id: record.tenant_id,
      });
    }
  } else {
    return errorResponse("Unknown action", 400);
  }

  return okResponse({ success: true, result });
}));
