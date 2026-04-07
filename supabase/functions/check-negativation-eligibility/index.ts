import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("check-negativation-eligibility", async (req) => {
  const supabase = adminClient();
  const { case_id, debt_id, tenant_id } = await req.json();
  const reasons: string[] = [];

  const { data: debt } = await supabase.from("debts").select("*").eq("id", debt_id).is("deleted_at", null).single();
  if (!debt) {
    return okResponse({ eligible: false, reasons: ["Dívida não encontrada"] });
  }

  const { data: config } = await supabase.from("negativation_configs").select("*").eq("tenant_id", tenant_id).single();
  const minDays = 30;
  const minValue = config?.min_debt_value_for_negativation ?? 100;

  if ((debt.days_overdue ?? 0) < minDays) {
    reasons.push(`Dívida vencida há apenas ${debt.days_overdue ?? 0} dias. Mínimo: ${minDays} dias.`);
  }
  if ((debt.total_amount ?? 0) < minValue) {
    reasons.push(`Valor da dívida (R$ ${debt.total_amount}) abaixo do mínimo (R$ ${minValue}).`);
  }

  const { data: caseData } = await supabase.from("collection_cases")
    .select("debtor_id, stage, debtor_document").eq("id", case_id).is("deleted_at", null).single();

  if (caseData) {
    const { data: restrictions } = await supabase.from("debtor_restrictions")
      .select("restriction_type").eq("cpf_cnpj", caseData.debtor_document).eq("active", true);

    if (restrictions?.some((r: any) => ["deceased", "do_not_contact"].includes(r.restriction_type))) {
      reasons.push("Devedor possui restrição ativa (óbito ou não contatar).");
    }
    if (caseData.stage === "contestacao") {
      reasons.push("Caso em estágio de contestação — negativação não permitida.");
    }
  }

  const { data: existing } = await supabase.from("negativation_records")
    .select("id, status").eq("case_id", case_id).eq("debt_id", debt_id)
    .in("status", ["pending_notification", "notification_sent", "pending_approval", "approved", "submitted", "active"]);

  if (existing && existing.length > 0) {
    reasons.push("Já existe negativação ativa ou em andamento para esta dívida.");
  }

  return okResponse({ eligible: reasons.length === 0, reasons });
}));
