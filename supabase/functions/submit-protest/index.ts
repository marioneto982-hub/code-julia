import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

async function mockSubmitProtest(payload: any) {
  await new Promise((r) => setTimeout(r, 200));
  return { success: true, provider_reference_id: "MOCK-PRO-" + crypto.randomUUID().slice(0, 8), cartorio_name: "1º Tabelião de Protestos - Mock", cartorio_protocol: "MOCK-" + Date.now(), status: "submitted" };
}
async function mockCancelProtest(refId: string) {
  await new Promise((r) => setTimeout(r, 150));
  return { success: true, cancellation_costs: 45.50, message: "Mock protest cancelled" };
}
async function mockCheckStatus(refId: string) {
  return { status: "intimation_sent", intimation_date: new Date().toISOString().split("T")[0] };
}

Deno.serve(guardedHandler("submit-protest", async (req) => {
  const supabase = adminClient();
  const { protest_id, action } = await req.json();

  const { data: record } = await supabase.from("protest_records").select("*").eq("id", protest_id).single();
  if (!record) return errorResponse("Registro não encontrado", 404);

  const provider = record.provider || "mock";
  let result: any;

  if (action === "submit") {
    if (record.status !== "approved") return errorResponse("Protesto não aprovado", 400);
    const payload = { debtor_id: record.debtor_id, debt_value: record.debt_value, debt_due_date: record.debt_due_date };
    result = provider === "mock" || Deno.env.get("APP_ENV") === "staging" ? await mockSubmitProtest(payload) : await mockSubmitProtest(payload);

    await supabase.from("protest_records").update({
      status: "submitted", submitted_at: new Date().toISOString(),
      provider_reference_id: result.provider_reference_id, cartorio_name: result.cartorio_name,
      cartorio_protocol: result.cartorio_protocol, provider_submission_payload: payload, provider_response: result,
    }).eq("id", protest_id);

    await supabase.from("negativation_protest_events").insert({
      reference_type: "protest", reference_id: protest_id, event_type: "submitted",
      description: `Protesto submetido ao cartório via ${provider}`, previous_status: record.status,
      new_status: "submitted", performer_type: "system", tenant_id: record.tenant_id,
      metadata: { provider, cartorio: result.cartorio_name },
    });
    await supabase.from("audit_logs").insert({
      tenant_id: record.tenant_id, entity_type: "protest", entity_id: protest_id,
      action: "protest.submitted", action_description: `Protesto ${record.protest_number} submetido ao cartório`,
      actor_type: "system", source: "edge_function", criticality: "critical",
      case_id: record.case_id, debtor_id: record.debtor_id,
    });

  } else if (action === "cancel") {
    result = provider === "mock" || Deno.env.get("APP_ENV") === "staging" ? await mockCancelProtest(record.provider_reference_id) : await mockCancelProtest(record.provider_reference_id);

    await supabase.from("protest_records").update({
      status: "cancelled", cancelled_at: new Date().toISOString(),
      cancellation_costs: result.cancellation_costs, cancellation_reason: "Pagamento confirmado",
    }).eq("id", protest_id);
    await supabase.from("negativation_protest_events").insert({
      reference_type: "protest", reference_id: protest_id, event_type: "cancelled",
      description: "Protesto cancelado após pagamento", previous_status: record.status,
      new_status: "cancelled", performer_type: "system", tenant_id: record.tenant_id,
      metadata: { cancellation_costs: result.cancellation_costs },
    });
    await supabase.from("audit_logs").insert({
      tenant_id: record.tenant_id, entity_type: "protest", entity_id: protest_id,
      action: "protest.cancelled", action_description: `Protesto ${record.protest_number} cancelado`,
      actor_type: "system", source: "edge_function", criticality: "critical",
      case_id: record.case_id, debtor_id: record.debtor_id,
    });

  } else if (action === "check_status") {
    result = provider === "mock" || Deno.env.get("APP_ENV") === "staging" ? await mockCheckStatus(record.provider_reference_id) : await mockCheckStatus(record.provider_reference_id);

    if (result.status === "intimation_sent" && record.status === "submitted") {
      const deadline = new Date();
      deadline.setDate(deadline.getDate() + 5);
      await supabase.from("protest_records").update({
        status: "intimation_sent", intimation_date: result.intimation_date,
        payment_window_deadline: deadline.toISOString().split("T")[0],
      }).eq("id", protest_id);
      await supabase.from("negativation_protest_events").insert({
        reference_type: "protest", reference_id: protest_id, event_type: "intimation_sent",
        description: "Intimação enviada pelo cartório ao devedor", previous_status: "submitted",
        new_status: "intimation_sent", performer_type: "provider", tenant_id: record.tenant_id,
        metadata: { intimation_date: result.intimation_date },
      });
    }
  } else {
    return errorResponse("Unknown action", 400);
  }

  return okResponse({ success: true, result });
}));
