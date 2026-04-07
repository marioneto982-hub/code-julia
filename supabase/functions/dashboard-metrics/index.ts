import { guardedHandler, adminClient, okResponse, errorResponse, corsHeaders } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(guardedHandler("dashboard-metrics", async (req) => {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("Unauthorized", 401);

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: authError } = await userClient.auth.getClaims(token);
  if (authError || !claimsData?.claims) return errorResponse("Unauthorized", 401);
  const userId = claimsData.claims.sub;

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
      const { data, error } = await admin.from("collection_cases")
        .select("id, total_debt, stage, assigned_to, assigned_type, portfolio_id, contact_score, priority, next_action, next_action_date, last_contact_at, recovery_score, debtors(name, document_number)")
        .eq("tenant_id", tenantId).not("stage", "in", "(encerrado,encerrado_sem_recuperacao)")
        .order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      result = (data || []).map((c: any) => ({
        ...c, debtor_name: c.debtors?.name || "N/A", debtor_document: c.debtors?.document_number || "", debtors: undefined,
      }));
      break;
    }
    default:
      return errorResponse("Unknown action", 400);
  }

  return okResponse({ data: result });
}));
