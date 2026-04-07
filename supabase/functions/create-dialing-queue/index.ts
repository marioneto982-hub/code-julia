import { guardedHandler, adminClient, okResponse, errorResponse, corsHeaders } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(guardedHandler("create-dialing-queue", async (req) => {
  const supabase = adminClient();

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("Missing authorization", 401);

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: authErr } = await userClient.auth.getClaims(token);
  if (authErr || !claimsData?.claims) return errorResponse("Unauthorized", 401);
  const userId = claimsData.claims.sub;

  const { name, walletId, priorityStrategy, filters } = await req.json();
  if (!name) return errorResponse("name required", 400);

  const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("user_id", userId).single();
  if (!profile?.tenant_id) return errorResponse("No tenant", 403);
  const tenantId = profile.tenant_id;

  let query = supabase.from("collection_cases")
    .select("id, recovery_score, total_debt_value, stage, last_contact_at")
    .eq("tenant_id", tenantId)
    .is("deleted_at", null)
    .not("stage", "in", "(encerrado_sem_recuperacao,encerrado_com_recuperacao)");

  if (walletId) query = query.eq("portfolio_id", walletId);
  if (filters) {
    if (filters.stages?.length > 0) query = query.in("stage", filters.stages);
    if (filters.minScore) query = query.gte("recovery_score", filters.minScore);
    if (filters.minValue) query = query.gte("total_debt_value", filters.minValue);
  }

  const { data: cases, error: casesErr } = await query.limit(500);
  if (casesErr) throw casesErr;
  if (!cases || cases.length === 0) return errorResponse("Nenhum caso elegível encontrado", 400);

  const strategy = priorityStrategy || "score_desc";
  const sorted = [...cases].sort((a, b) => {
    switch (strategy) {
      case "score_desc": return (b.recovery_score || 0) - (a.recovery_score || 0);
      case "value_desc": return (b.total_debt_value || 0) - (a.total_debt_value || 0);
      case "oldest_first": return new Date(a.last_contact_at || "2000-01-01").getTime() - new Date(b.last_contact_at || "2000-01-01").getTime();
      default: return (b.recovery_score || 0) - (a.recovery_score || 0);
    }
  });

  const casesOrder = sorted.map(c => c.id);
  const { data: queue, error: queueErr } = await supabase.from("dialing_queues").insert({
    name, operator_id: userId, wallet_id: walletId || null, priority_strategy: strategy,
    status: "active", total_cases: casesOrder.length, cases_order: casesOrder,
    current_case_id: casesOrder[0] || null, started_at: new Date().toISOString(),
    tenant_id: tenantId, created_by: userId,
  }).select("id, name, total_cases, status").single();

  if (queueErr) throw queueErr;
  return okResponse(queue);
}));
