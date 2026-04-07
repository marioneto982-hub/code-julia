import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CLOSED_CASE_STAGES = new Set([
  "encerrado",
  "encerrado_sem_recuperacao",
  "encerrado_com_recuperacao",
]);
const INACTIVE_DEBT_STATUSES = new Set(["paga", "paid", "cancelada", "prescrita"]);

Deno.serve(guardedHandler("dashboard-metrics", async (req) => {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("Unauthorized", 401);

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, serviceRoleKey, {
    global: { headers: { Authorization: authHeader } },
  });
  
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user?.id) return errorResponse("Unauthorized", 401);
  const userId = user.id;

  const admin = adminClient();
  const { data: profile } = await admin.from("profiles").select("tenant_id").eq("user_id", userId).maybeSingle();
  if (!profile?.tenant_id) return errorResponse("No tenant", 400);
  const tenantId = profile.tenant_id;

  const body = await req.json();
  const { action, date_from, date_to } = body;
  let result: unknown;

  switch (action) {
    case "executive_summary": {
      const { data, error } = await admin.rpc("get_executive_summary", {
        p_tenant_id: tenantId,
        p_date_from: date_from || new Date(Date.now() - 30 * 86400000).toISOString(),
        p_date_to: date_to || new Date().toISOString(),
      });
      if (error) throw error;
      result = data;
      break;
    }
    case "recovery_funnel": {
      const { data, error } = await admin.rpc("get_recovery_funnel", { p_tenant_id: tenantId });
      if (error) throw error;
      result = data;
      break;
    }
    case "aging_analysis": {
      const { data, error } = await admin.rpc("get_aging_analysis", { p_tenant_id: tenantId });
      if (error) throw error;
      result = data;
      break;
    }
    case "wallet_productivity": {
      const { data, error } = await admin.rpc("get_wallet_productivity", { p_tenant_id: tenantId });
      if (error) throw error;
      result = data;
      break;
    }
    case "operational_alerts": {
      const { data, error } = await admin.rpc("get_operational_alerts", { p_tenant_id: tenantId });
      if (error) throw error;
      result = data;
      break;
    }
    case "promises_due_today": {
      const { data, error } = await admin.rpc("get_promises_due_today", { p_tenant_id: tenantId });
      if (error) throw error;
      result = data;
      break;
    }
    case "boletos_due_today": {
      const { data, error } = await admin.rpc("get_boletos_due_today", { p_tenant_id: tenantId });
      if (error) throw error;
      result = data;
      break;
    }
    case "recent_cases": {
      const [{ data: cases, error: casesError }, { data: debts, error: debtsError }] = await Promise.all([
        admin.from("collection_cases")
          .select("id, debtor_id, total_debt, stage, assigned_to, assigned_type, portfolio_id, contact_score, priority, next_action, next_action_date, last_contact_at, recovery_score, created_at, deleted_at, debtors(name, document_number)")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false }),
        admin.from("debts")
          .select("debtor_id, original_amount, total_amount, status, deleted_at")
          .eq("tenant_id", tenantId),
      ]);

      if (casesError) throw casesError;
      if (debtsError) throw debtsError;

      const debtByDebtor = new Map<string, { debt_count: number; total_original_amount: number }>();
      for (const debt of debts || []) {
        if (!debt.debtor_id || debt.deleted_at || INACTIVE_DEBT_STATUSES.has(debt.status || "")) continue;
        const current = debtByDebtor.get(debt.debtor_id) || { debt_count: 0, total_original_amount: 0 };
        current.debt_count += 1;
        current.total_original_amount += Number(debt.original_amount || 0);
        debtByDebtor.set(debt.debtor_id, current);
      }

      const recentCases = [];
      const seenDebtors = new Set<string>();
      for (const currentCase of cases || []) {
        if (!currentCase.debtor_id || currentCase.deleted_at || CLOSED_CASE_STAGES.has(currentCase.stage)) continue;
        if (seenDebtors.has(currentCase.debtor_id)) continue;

        seenDebtors.add(currentCase.debtor_id);
        recentCases.push({
          ...currentCase,
          debt_count: debtByDebtor.get(currentCase.debtor_id)?.debt_count || 0,
          total_debt: debtByDebtor.get(currentCase.debtor_id)?.total_original_amount || 0,
          debtor_name: (currentCase.debtors as any)?.name || "N/A",
          debtor_document: (currentCase.debtors as any)?.document_number || "",
          debtors: undefined,
        });
      }

      result = recentCases;
      break;
    }
    default:
      return errorResponse("Unknown action", 400);
  }

  return okResponse({ data: result });
}));
