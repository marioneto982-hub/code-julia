import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(guardedHandler("rollback-import-batch", async (req) => {
  const supabase = adminClient();

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("Unauthorized", 401);

  // FIX-A: usar ANON_KEY (não SERVICE_ROLE_KEY) para validar JWT do usuário via RLS
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: authData, error: authErr } = await userClient.auth.getUser();
  if (authErr || !authData?.user?.id) return errorResponse("Unauthorized", 401);
  const userId = authData.user.id;

  const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("user_id", userId).single();
  if (!profile?.tenant_id) return errorResponse("No tenant", 403);

  const { batch_id, reason } = await req.json();
  if (!batch_id || !reason) return errorResponse("batch_id and reason required", 400);

  const { data: batch, error: bErr } = await supabase
    .from("import_batches").select("*").eq("id", batch_id).eq("tenant_id", profile.tenant_id).single();
  if (bErr || !batch) return errorResponse("Batch not found", 404);

  if (!batch.rollback_available) return errorResponse("Rollback not available for this batch", 400);
  if (batch.rollback_available_until && new Date(batch.rollback_available_until) < new Date()) {
    return errorResponse("Rollback window expired", 400);
  }
  if (batch.rolled_back_at) return errorResponse("Batch already rolled back", 400);

  const { data: rows } = await supabase
    .from("import_rows").select("resulting_case_id, resulting_debtor_id, resulting_debt_id")
    .eq("batch_id", batch_id).eq("processed", true);

  const caseIds = [...new Set((rows || []).map(r => r.resulting_case_id).filter(Boolean))];
  const debtorIds = [...new Set((rows || []).map(r => r.resulting_debtor_id).filter(Boolean))];
  const debtIds = [...new Set((rows || []).map(r => r.resulting_debt_id).filter(Boolean))];

  // ── Pre-flight: check for activity that blocks rollback ──

  const blockedCases: Array<{ case_id: string; reason: string }> = [];

  if (caseIds.length > 0) {
    // Existing checks: contacts and agreements
    const { count: actionCount } = await supabase
      .from("case_contacts").select("*", { count: "exact", head: true }).in("case_id", caseIds.slice(0, 100));
    if ((actionCount || 0) > 0) return errorResponse(`Cannot rollback: ${actionCount} contacts already registered`, 400);

    const { count: agreementCount } = await supabase
      .from("negotiation_agreements").select("*", { count: "exact", head: true }).in("case_id", caseIds.slice(0, 100));
    if ((agreementCount || 0) > 0) return errorResponse("Cannot rollback: agreements exist on imported cases", 400);

    // FIX-B: Check ai_sessions with status = 'active'
    const { data: activeSessions } = await supabase
      .from("ai_sessions")
      .select("case_id")
      .in("case_id", caseIds.slice(0, 100))
      .eq("status", "active");
    if (activeSessions && activeSessions.length > 0) {
      for (const s of activeSessions) {
        blockedCases.push({ case_id: s.case_id, reason: "ai_session_active" });
      }
    }

    // FIX-C: Check asaas_payments with status IN ('pendente', 'pago')
    const { data: activePayments } = await supabase
      .from("asaas_payments")
      .select("caso_id")
      .in("caso_id", caseIds.slice(0, 100))
      .in("status", ["pendente", "pago"]);
    if (activePayments && activePayments.length > 0) {
      for (const p of activePayments) {
        if (!blockedCases.some(b => b.case_id === p.caso_id)) {
          blockedCases.push({ case_id: p.caso_id, reason: "asaas_payment_active" });
        }
      }
    }
  }

  // Cases safe to delete = all cases minus blocked ones
  const blockedCaseIds = new Set(blockedCases.map(b => b.case_id));
  const safeCaseIds = caseIds.filter(id => !blockedCaseIds.has(id));

  const now = new Date().toISOString();

  // Soft-delete safe cases
  for (const cid of safeCaseIds) {
    await supabase.from("collection_cases").update({ deleted_at: now, stage: "encerrado_sem_recuperacao" }).eq("id", cid);
  }

  // FIX-D: Soft-delete debts linked to safe cases
  const safeDebtIds = debtIds.filter(did => {
    const row = (rows || []).find(r => r.resulting_debt_id === did);
    return row && safeCaseIds.includes(row.resulting_case_id);
  });
  let debtsDeleted = 0;
  if (safeDebtIds.length > 0) {
    const { count } = await supabase
      .from("debts")
      .update({ deleted_at: now })
      .in("id", safeDebtIds)
      .select("id", { count: "exact", head: true });
    debtsDeleted = count || 0;
  }

  // FIX-E: Soft-delete debtors created exclusively by this batch (no other active cases)
  const safeDebtorIds = [...new Set(
    (rows || [])
      .filter(r => r.resulting_debtor_id && safeCaseIds.includes(r.resulting_case_id))
      .map(r => r.resulting_debtor_id),
  )];
  let debtorsDeleted = 0;
  for (const did of safeDebtorIds) {
    const { count: otherCases } = await supabase
      .from("collection_cases")
      .select("id", { count: "exact", head: true })
      .eq("debtor_id", did)
      .eq("tenant_id", profile.tenant_id)
      .is("deleted_at", null);
    if ((otherCases || 0) === 0) {
      await supabase.from("debtors").update({ deleted_at: now }).eq("id", did);
      debtorsDeleted++;
    }
  }

  await supabase.from("import_batches").update({
    rolled_back_at: now, rolled_back_by: userId, rollback_reason: reason, rollback_available: false,
  }).eq("id", batch_id);

  await supabase.from("audit_logs").insert({
    tenant_id: profile.tenant_id, entity_type: "import_batch", entity_id: batch_id,
    action: "import.batch_rolled_back",
    action_description: `Import batch rolled back. ${safeCaseIds.length} cases soft-deleted, ${debtsDeleted} debts, ${debtorsDeleted} debtors. ${blockedCases.length} cases blocked. Reason: ${reason}`,
    user_id: userId, actor_type: "human", source: "web_app",
    criticality: "critical", occurred_at: now,
  });

  return okResponse({
    success: true,
    cases_affected: safeCaseIds.length,
    debts_deleted: debtsDeleted,
    debtors_deleted: debtorsDeleted,
    blocked_cases: blockedCases,
    debtors_affected: safeDebtorIds.length,
  });
}));
