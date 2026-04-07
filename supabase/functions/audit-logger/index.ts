import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("audit-logger", async (req) => {
  const supabase = adminClient();
  const body = await req.json();
  const { action, ...payload } = body;

  if (action === "create_log") {
    const {
      tenant_id, event_category, event_type, event_label, criticality,
      actor_id, actor_name, actor_type, actor_profile,
      case_id, case_number, debtor_id, debtor_name,
      wallet_id, wallet_name,
      target_entity_type, target_entity_id, target_entity_label,
      action_description, context, before_state, after_state, diff,
      approval_id, session_id, request_id, source,
    } = payload;

    if (!tenant_id || !event_category || !action_description) {
      return errorResponse("Missing required fields", 400);
    }

    const { data: logNum } = await supabase.rpc("generate_log_number", { p_tenant_id: tenant_id });

    const { data, error } = await supabase.from("audit_logs").insert({
      log_number: logNum, tenant_id,
      event_category: event_category || "system", entity_type: event_type || event_category,
      action: event_type || "unknown", event_label: event_label || action_description?.substring(0, 80),
      criticality: criticality || "low", user_id: actor_id || null,
      actor_name: actor_name || "Sistema", actor_type: actor_type || "system", actor_profile,
      user_email: null, ip_address: null, user_agent: null,
      case_id, case_number, debtor_id, debtor_name, wallet_id, wallet_name,
      target_entity_type, target_entity_id, target_entity_label, action_description,
      context: context || {}, old_value: before_state || null, new_value: after_state || null,
      before_state, after_state, diff, approval_id, session_id, request_id,
      source: source || "web_app", occurred_at: new Date().toISOString(),
    }).select().single();

    if (error) throw error;
    return okResponse({ success: true, log: data });
  }

  if (action === "export_logs") {
    const { tenant_id, filters, justification, actor_id, actor_name: aName } = payload;
    if (!tenant_id || !justification) {
      return errorResponse("Justification required for export", 400);
    }

    let query = supabase.from("audit_logs").select("*").eq("tenant_id", tenant_id).order("occurred_at", { ascending: false }).limit(10000);
    if (filters?.event_category) query = query.eq("event_category", filters.event_category);
    if (filters?.criticality) query = query.eq("criticality", filters.criticality);
    if (filters?.date_from) query = query.gte("occurred_at", filters.date_from);
    if (filters?.date_to) query = query.lte("occurred_at", filters.date_to);
    if (filters?.case_id) query = query.eq("case_id", filters.case_id);
    if (filters?.user_id) query = query.eq("user_id", filters.user_id);

    const { data, error } = await query;
    if (error) throw error;

    const { data: logNum } = await supabase.rpc("generate_log_number", { p_tenant_id: tenant_id });
    await supabase.from("audit_logs").insert({
      log_number: logNum, tenant_id,
      event_category: "data_export", entity_type: "exp.audit_exported",
      action: "exp.audit_exported", event_label: "Auditoria exportada",
      criticality: "critical", user_id: actor_id,
      actor_name: aName || "Sistema", actor_type: "human",
      action_description: `Exportação de ${(data || []).length} registros de auditoria. Justificativa: ${justification}`,
      source: "web_app", occurred_at: new Date().toISOString(),
    });

    return okResponse({ success: true, data, count: (data || []).length });
  }

  return errorResponse("Unknown action", 400);
}));
