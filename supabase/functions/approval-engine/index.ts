import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { guardedHandler, adminClient, corsHeaders, okResponse, errorResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("approval-engine", async (req) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabase = adminClient();

  // ─── Auth via JWT claims ───
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("Não autorizado", 401);

  const anonClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!);
  const { data: { user }, error: authErr } = await anonClient.auth.getUser(authHeader.replace("Bearer ", ""));
  if (authErr || !user) return errorResponse("Não autorizado", 401);

  const { data: profile } = await supabase.from("profiles").select("tenant_id, full_name").eq("user_id", user.id).single();
  if (!profile?.tenant_id) return errorResponse("Tenant não encontrado", 403);
  const tenantId = profile.tenant_id;

  const body = await req.json();
  const { action } = body;
  if (!action) return errorResponse("action é obrigatório");

  // Helper to insert event
  async function insertEvent(approvalId: string, eventType: string, description: string, prevStatus: string | null, newStatus: string | null, performedBy: string | null, performerType = "human", metadata = {}) {
    await supabase.from("approval_events").insert({
      approval_id: approvalId,
      event_type: eventType,
      description,
      previous_status: prevStatus,
      new_status: newStatus,
      performed_by: performedBy,
      performer_type: performerType,
      metadata,
      tenant_id: tenantId,
    });
  }

  if (action === "create") {
    const { approval_type, risk_level, case_id, debtor_id, portfolio_id, action_payload, policy_comparison, case_snapshot, min_authority_level } = body;

    const { data: numData } = await supabase.rpc("generate_approval_number", { p_tenant_id: tenantId });

    const { data: policyConfig } = await supabase
      .from("approval_policy_config")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("approval_type", approval_type)
      .maybeSingle();

    const deadlineHours = policyConfig?.deadline_hours || 48;
    const deadlineAt = new Date(Date.now() + deadlineHours * 60 * 60 * 1000).toISOString();

    const priorityMap: Record<string, string> = { critical: "urgent", high: "high", medium: "medium", low: "low" };
    const priority = priorityMap[risk_level] || "medium";

    const { data: approval, error } = await supabase.from("approval_requests_v2").insert({
      approval_number: numData,
      approval_type,
      risk_level,
      priority,
      case_id,
      debtor_id,
      portfolio_id,
      requested_by: user.id,
      min_authority_level: min_authority_level || policyConfig?.min_authority_level || "supervisor",
      deadline_at: deadlineAt,
      assigned_approver_id: policyConfig?.auto_assign_to || null,
      action_payload: action_payload || {},
      policy_comparison: policy_comparison || {},
      case_snapshot: case_snapshot || {},
      tenant_id: tenantId,
    }).select().single();

    if (error) throw error;

    await insertEvent(approval.id, "created", `Aprovação ${numData} criada por ${profile.full_name}`, null, "pending", user.id, "human", { approval_type, risk_level });

    if (policyConfig?.auto_assign_to) {
      await insertEvent(approval.id, "assigned", `Atribuída automaticamente ao aprovador configurado`, "pending", "pending", null, "system");
    }

    // Audit log
    await supabase.from("audit_logs").insert({
      tenant_id: tenantId,
      entity_type: "approval",
      entity_id: approval.id,
      action: "approval.created",
      action_description: `Aprovação ${numData} criada (${approval_type}, risco: ${risk_level})`,
      actor_type: "human",
      user_id: user.id,
      source: "approval-engine",
      criticality: risk_level === "critical" ? "critical" : "medium",
    }).then(() => {}).catch(() => {});

    return okResponse({ success: true, approval });
  }

  if (action === "decide") {
    const { approval_id, decision, justification } = body;

    if (!justification || justification.trim().length < 20) {
      return errorResponse("Justificativa deve ter no mínimo 20 caracteres");
    }

    const { data: approval } = await supabase.from("approval_requests_v2").select("*").eq("id", approval_id).eq("tenant_id", tenantId).single();
    if (!approval) return errorResponse("Aprovação não encontrada", 404);
    if (!["pending", "resubmitted"].includes(approval.status)) {
      return errorResponse(`Não é possível decidir aprovação com status ${approval.status}`);
    }

    // Cannot approve own request
    if (approval.requested_by === user.id) {
      return errorResponse("Não é permitido aprovar solicitação própria", 403);
    }

    const prevStatus = approval.status;
    let newStatus: string;
    let eventType: string;
    const updateData: Record<string, unknown> = {
      decided_by: user.id,
      decided_at: new Date().toISOString(),
      decision,
      decision_justification: justification,
    };

    if (decision === "approved") {
      newStatus = "approved";
      eventType = "decision_approved";
    } else if (decision === "refused") {
      newStatus = "refused";
      eventType = "decision_refused";
    } else if (decision === "adjustment_requested") {
      newStatus = "adjustment_requested";
      eventType = "adjustment_requested";
      updateData.adjustment_instructions = body.adjustment_instructions || justification;
    } else {
      return errorResponse("Decisão inválida");
    }

    updateData.status = newStatus;

    const { error } = await supabase.from("approval_requests_v2").update(updateData).eq("id", approval_id);
    if (error) throw error;

    await insertEvent(approval_id, eventType, `${decision === "approved" ? "Aprovada" : decision === "refused" ? "Reprovada" : "Ajuste solicitado"} por ${profile.full_name}: ${justification.substring(0, 100)}`, prevStatus, newStatus, user.id);

    // Audit log para decisões
    await supabase.from("audit_logs").insert({
      tenant_id: tenantId,
      entity_type: "approval",
      entity_id: approval_id,
      action: `approval.${decision}`,
      action_description: `Aprovação ${approval.approval_number} ${decision} por ${profile.full_name}`,
      actor_type: "human",
      user_id: user.id,
      source: "approval-engine",
      criticality: "high",
    }).then(() => {}).catch(() => {});

    return okResponse({ success: true, status: newStatus });
  }

  if (action === "resubmit") {
    const { approval_id, notes } = body;

    const { data: approval } = await supabase.from("approval_requests_v2").select("*").eq("id", approval_id).eq("tenant_id", tenantId).single();
    if (!approval) return errorResponse("Aprovação não encontrada", 404);
    if (approval.status !== "adjustment_requested") {
      return errorResponse("Apenas aprovações com ajuste solicitado podem ser resubmetidas");
    }

    const { data: policyConfig } = await supabase.from("approval_policy_config").select("deadline_hours").eq("tenant_id", tenantId).eq("approval_type", approval.approval_type).maybeSingle();
    const deadlineHours = policyConfig?.deadline_hours || 48;

    const { error } = await supabase.from("approval_requests_v2").update({
      status: "resubmitted",
      resubmitted_at: new Date().toISOString(),
      resubmission_notes: notes,
      deadline_at: new Date(Date.now() + deadlineHours * 60 * 60 * 1000).toISOString(),
      decided_by: null,
      decided_at: null,
      decision: null,
      decision_justification: null,
      reminder_sent_at: null,
    }).eq("id", approval_id);
    if (error) throw error;

    await insertEvent(approval_id, "resubmitted", `Resubmetida por ${profile.full_name}: ${(notes || "").substring(0, 100)}`, "adjustment_requested", "resubmitted", user.id);

    return okResponse({ success: true });
  }

  if (action === "cancel") {
    const { approval_id, reason } = body;

    const { data: approval } = await supabase.from("approval_requests_v2").select("*").eq("id", approval_id).eq("tenant_id", tenantId).single();
    if (!approval) return errorResponse("Aprovação não encontrada", 404);
    if (!["pending", "adjustment_requested", "resubmitted"].includes(approval.status)) {
      return errorResponse("Não é possível cancelar esta aprovação");
    }

    const prevStatus = approval.status;
    const { error } = await supabase.from("approval_requests_v2").update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: user.id,
      cancellation_reason: reason,
    }).eq("id", approval_id);
    if (error) throw error;

    await insertEvent(approval_id, "cancelled", `Cancelada por ${profile.full_name}: ${(reason || "").substring(0, 100)}`, prevStatus, "cancelled", user.id);

    return okResponse({ success: true });
  }

  if (action === "execute") {
    const { approval_id, execution_reference_type, execution_reference_id, execution_snapshot } = body;

    const { data: approval } = await supabase.from("approval_requests_v2").select("*").eq("id", approval_id).eq("tenant_id", tenantId).single();
    if (!approval) return errorResponse("Aprovação não encontrada", 404);
    if (approval.status !== "approved") {
      return errorResponse("Apenas aprovações com status approved podem ser executadas");
    }

    const { error } = await supabase.from("approval_requests_v2").update({
      status: "executed",
      executed_at: new Date().toISOString(),
      execution_reference_type,
      execution_reference_id,
      execution_snapshot: execution_snapshot || {},
    }).eq("id", approval_id);
    if (error) throw error;

    await insertEvent(approval_id, "executed", `Ação executada com sucesso`, "approved", "executed", user.id);

    return okResponse({ success: true });
  }

  if (action === "assign") {
    const { approval_id, approver_id } = body;

    const { error } = await supabase.from("approval_requests_v2").update({
      assigned_approver_id: approver_id,
    }).eq("id", approval_id).eq("tenant_id", tenantId);
    if (error) throw error;

    await insertEvent(approval_id, "assigned", `Atribuída pelo gestor`, null, null, user.id);

    return okResponse({ success: true });
  }

  if (action === "check_expired") {
    const now = new Date().toISOString();
    const { data: expired } = await supabase.from("approval_requests_v2")
      .select("id, status, approval_type")
      .eq("tenant_id", tenantId)
      .in("status", ["pending", "resubmitted"])
      .lt("deadline_at", now);

    if (expired && expired.length > 0) {
      for (const ap of expired) {
        const { data: policy } = await supabase.from("approval_policy_config")
          .select("on_expiry")
          .eq("tenant_id", tenantId)
          .eq("approval_type", ap.approval_type)
          .maybeSingle();

        const expiryAction = policy?.on_expiry || "cancel_action";
        let newStatus = "expired";
        if (expiryAction === "auto_refuse") newStatus = "refused";

        await supabase.from("approval_requests_v2").update({
          status: newStatus,
          expired_at: now,
          ...(expiryAction === "auto_refuse" ? { decision: "refused", decision_justification: "Recusada automaticamente por expiração do prazo" } : {}),
        }).eq("id", ap.id);

        await insertEvent(ap.id, "expired", `Aprovação expirada - ação: ${expiryAction}`, ap.status, newStatus, null, "system");
      }
    }

    return okResponse({ success: true, expired_count: expired?.length || 0 });
  }

  if (action === "save_policy") {
    const { approval_type, min_authority_level, deadline_hours, auto_assign_to, notify_profiles, on_expiry, reminder_at_hours_remaining, require_dual_approval } = body;

    const { data, error } = await supabase.from("approval_policy_config").upsert({
      approval_type,
      min_authority_level: min_authority_level || "supervisor",
      deadline_hours: deadline_hours || 48,
      auto_assign_to,
      notify_profiles: notify_profiles || [],
      on_expiry: on_expiry || "cancel_action",
      reminder_at_hours_remaining: reminder_at_hours_remaining || 12,
      require_dual_approval: require_dual_approval || false,
      updated_by: user.id,
      updated_at: new Date().toISOString(),
      tenant_id: tenantId,
    }, { onConflict: "tenant_id,approval_type" }).select().single();

    if (error) throw error;
    return okResponse({ success: true, data });
  }

  return errorResponse(`Ação desconhecida: ${action}`);
}));
