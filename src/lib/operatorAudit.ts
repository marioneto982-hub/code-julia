import { supabase } from "@/integrations/supabase/client";

interface AuditParams {
  action: string;
  tenantId: string;
  userId?: string;
  caseId?: string;
  debtorId?: string;
  portfolioId?: string;
  description?: string;
  metadata?: Record<string, unknown>;
}

export async function logOperatorAction(params: AuditParams): Promise<void> {
  try {
    const entityType = params.caseId
      ? "case"
      : params.debtorId
        ? "debtor"
        : params.portfolioId
          ? "portfolio"
          : "system";
    const entityId = params.caseId || params.debtorId || params.portfolioId || undefined;

    await (supabase as any).from("audit_logs").insert({
      tenant_id: params.tenantId,
      user_id: params.userId || null,
      action: params.action,
      entity_type: entityType,
      entity_id: entityId || null,
      target_entity_type: entityType,
      target_entity_id: entityId || null,
      action_description: params.description || params.action,
      case_id: params.caseId || null,
      debtor_id: params.debtorId || null,
      wallet_id: params.portfolioId || null,
      context: params.metadata ? params.metadata : null,
      source: "frontend",
      actor_type: "operator",
      event_category: "operator_action",
      occurred_at: new Date().toISOString(),
    });
  } catch (e) {
    console.error("[audit] Failed to log operator action:", e);
  }
}
