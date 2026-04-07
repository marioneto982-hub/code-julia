import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("calculate-recovery-score", async (req) => {
  const supabase = adminClient();
  const { case_id, trigger_event } = await req.json();

  if (!case_id) {
    return errorResponse("case_id required", 400);
  }

  const { data: caseData, error: caseErr } = await supabase
    .from("collection_cases").select("*, debtors(*)").eq("id", case_id).is("deleted_at", null).single();
  if (caseErr || !caseData) throw new Error(caseErr?.message || "Case not found");

  const tenant_id = caseData.tenant_id;
  const debtor = caseData.debtors;

  // 1. Data quality (15%)
  let dataQuality = 100;
  for (const f of ["name", "document_number", "phone_primary", "email"]) {
    if (!debtor?.[f]) dataQuality -= 25;
  }
  dataQuality = Math.max(0, Math.min(100, dataQuality));

  // 2. Contact responsiveness (20%)
  const { count: totalContacts } = await supabase.from("case_contacts").select("*", { count: "exact", head: true }).eq("case_id", case_id);
  const { count: answeredContacts } = await supabase.from("case_contacts").select("*", { count: "exact", head: true }).eq("case_id", case_id).eq("result", "answered");

  let responsiveness = 0;
  if ((totalContacts || 0) > 0) {
    const rate = (answeredContacts || 0) / (totalContacts || 1);
    if (rate > 0.8) responsiveness = 100;
    else if (rate > 0.5) responsiveness = 80;
    else if (rate > 0.2) responsiveness = 50;
    else responsiveness = 20;
  }
  if (debtor?.phone_primary || debtor?.email) responsiveness = Math.min(100, responsiveness + 10);

  // 3. Negotiation engagement (20%)
  const { data: trail } = await supabase.from("negotiation_trails").select("status").eq("case_id", case_id).maybeSingle();
  const engagementMap: Record<string, number> = {
    no_negotiation: 0, in_approach: 30, proposal_sent: 50, counter_proposal_received: 70,
    promise_registered: 80, agreement_formalized: 90, awaiting_payment: 90, partially_paid: 95,
    fully_paid: 100, renegotiating: 60, broken: 20, closed: 10, lost: 0,
  };
  const engagement = trail ? (engagementMap[trail.status] ?? 50) : 0;

  // 4. Fulfillment history (15%)
  const { data: promises } = await supabase.from("payment_promises").select("status").eq("case_id", case_id);
  let fulfillment = 50;
  if (promises && promises.length > 0) {
    const fulfilled = promises.filter(p => p.status === "fulfilled").length;
    const broken = promises.filter(p => p.status === "broken").length;
    fulfillment = Math.max(0, Math.round((fulfilled / promises.length) * 100) - (broken * 30));
  }
  const { data: agreements } = await supabase.from("negotiation_agreements").select("status").eq("case_id", case_id);
  if (agreements?.some(a => a.status === "completed")) fulfillment = Math.min(100, fulfillment + 20);
  if (agreements?.some(a => a.status === "broken")) fulfillment = Math.max(0, fulfillment - 30);

  // 5. Debt profile (15%)
  const overdueDays = caseData.overdue_days || 0;
  let debtProfile = 80;
  if (overdueDays > 360) debtProfile = 20;
  else if (overdueDays > 180) debtProfile = 40;
  else if (overdueDays > 90) debtProfile = 60;
  if ((caseData.total_current_balance || 0) > 50000) debtProfile = Math.max(0, debtProfile - 10);

  // 6. Current stage (15%)
  const stageScores: Record<string, number> = {
    novo: 50, imported: 50, em_validacao_cadastral: 45, pronto_para_contato: 50,
    primeira_tentativa: 45, contato_inicial: 50, contato_estabelecido: 60,
    em_negociacao: 65, proposta_enviada: 70, promessa_de_pagamento: 75,
    acordo: 80, aguardando_pagamento: 85, pagamento: 85,
    pago_parcial: 90, pago_total: 100,
    sem_resposta: 25, contato_invalido: 15, recusa_de_reconhecimento: 10,
    contestacao: 15, quebra_de_acordo: 20, inadimplente: 30,
    escalado_humano: 40, escalado_supervisor: 35,
    juridico: 25, encerrado: 50,
    encerrado_sem_recuperacao: 10, encerrado_com_recuperacao: 100,
  };
  const stageScore = stageScores[caseData.stage || "novo"] ?? 50;

  const score = Math.round(
    dataQuality * 0.15 + responsiveness * 0.20 + engagement * 0.20 +
    fulfillment * 0.15 + debtProfile * 0.15 + stageScore * 0.15
  );
  const finalScore = Math.max(0, Math.min(100, score));

  const components = {
    data_quality: { score: dataQuality, weight: 0.15 },
    responsiveness: { score: responsiveness, weight: 0.20, total_contacts: totalContacts, answered: answeredContacts },
    engagement: { score: engagement, weight: 0.20, trail_status: trail?.status },
    fulfillment: { score: fulfillment, weight: 0.15, promises: promises?.length || 0 },
    debt_profile: { score: debtProfile, weight: 0.15, overdue_days: overdueDays },
    stage: { score: stageScore, weight: 0.15, current: caseData.stage },
  };

  await supabase.from("collection_cases").update({ recovery_score: finalScore }).eq("id", case_id);
  await supabase.from("case_score_history").insert({
    tenant_id, case_id, score: finalScore, components_snapshot: components, trigger_event: trigger_event || "manual",
  });

  return okResponse({ success: true, score: finalScore, components });
}));
