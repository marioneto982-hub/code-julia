import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(guardedHandler("rollback-import-batch", async (req) => {
  const supabase = adminClient();

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("Unauthorized", 401);

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: authErr } = await userClient.auth.getClaims(token);
  if (authErr || !claimsData?.claims) return errorResponse("Unauthorized", 401);
  const userId = claimsData.claims.sub;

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

  if (caseIds.length > 0) {
    const { count: actionCount } = await supabase
      .from("case_contacts").select("*", { count: "exact", head: true }).in("case_id", caseIds.slice(0, 100));
    if ((actionCount || 0) > 0) return errorResponse(`Cannot rollback: ${actionCount} contacts already registered`, 400);

    const { count: agreementCount } = await supabase
      .from("negotiation_agreements").select("*", { count: "exact", head: true }).in("case_id", caseIds.slice(0, 100));
    if ((agreementCount || 0) > 0) return errorResponse("Cannot rollback: agreements exist on imported cases", 400);
  }

  const now = new Date().toISOString();
  for (const cid of caseIds) {
    await supabase.from("collection_cases").update({ deleted_at: now, stage: "encerrado_sem_recuperacao" }).eq("id", cid);
  }

  await supabase.from("import_batches").update({
    rolled_back_at: now, rolled_back_by: userId, rollback_reason: reason, rollback_available: false,
  }).eq("id", batch_id);

  await supabase.from("audit_logs").insert({
    tenant_id: profile.tenant_id, entity_type: "import_batch", entity_id: batch_id,
    action: "import.batch_rolled_back",
    action_description: `Import batch rolled back. ${caseIds.length} cases soft-deleted. Reason: ${reason}`,
    user_id: userId, actor_type: "human", source: "web_app",
    criticality: "critical", occurred_at: now,
  });

  return okResponse({ success: true, cases_affected: caseIds.length, debtors_affected: debtorIds.length });
}));
