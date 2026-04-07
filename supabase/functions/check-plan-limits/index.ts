import { guardedHandler, adminClient, okResponse, errorResponse, corsHeaders } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("check-plan-limits", async (req) => {
  const supabase = adminClient();
  const { company_id, limit_type } = await req.json();

  if (!company_id || !limit_type) {
    return errorResponse("company_id and limit_type required", 400);
  }

  const { data: subscription } = await supabase
    .from("company_subscriptions").select("*, plan:saas_plans(*)").eq("company_id", company_id).single();

  if (!subscription || !subscription.plan) {
    return okResponse({ allowed: true, reason: "No subscription configured" });
  }

  if (subscription.status === "cancelled" || subscription.status === "paused") {
    return new Response(JSON.stringify({
      allowed: false, error: "plan_inactive", message: "Subscription is " + subscription.status,
    }), { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }

  const plan = subscription.plan;
  const today = new Date().toISOString().split("T")[0];
  const monthStart = today.slice(0, 7) + "-01";

  let current = 0;
  let limit: number | null = null;

  switch (limit_type) {
    case "max_operators": {
      limit = plan.max_operators;
      const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("tenant_id", company_id);
      current = count || 0;
      break;
    }
    case "max_wallets": {
      limit = plan.max_wallets;
      const { count } = await supabase.from("client_portfolios").select("id", { count: "exact", head: true }).eq("tenant_id", company_id).neq("status", "arquivada");
      current = count || 0;
      break;
    }
    case "max_active_cases": {
      limit = plan.max_active_cases;
      const { count } = await supabase.from("collection_cases").select("id", { count: "exact", head: true }).eq("tenant_id", company_id).not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)");
      current = count || 0;
      break;
    }
    case "max_imports_per_month": {
      limit = plan.max_imports_per_month;
      const { count } = await supabase.from("import_batches").select("id", { count: "exact", head: true }).eq("tenant_id", company_id).gte("created_at", monthStart);
      current = count || 0;
      break;
    }
    case "ai_sessions_per_month": {
      limit = plan.ai_sessions_per_month;
      const { count } = await supabase.from("ai_sessions").select("id", { count: "exact", head: true }).eq("tenant_id", company_id).gte("created_at", monthStart);
      current = count || 0;
      break;
    }
    case "api_access": {
      const allowed = plan.api_access === true;
      return new Response(JSON.stringify({
        allowed, error: allowed ? undefined : "plan_limit_reached", limit_type: "api_access",
        message: allowed ? "API access allowed" : "API access not included in current plan",
      }), { status: allowed ? 200 : 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    case "portal_self_service": {
      const allowed = plan.portal_self_service === true;
      return new Response(JSON.stringify({
        allowed, error: allowed ? undefined : "plan_limit_reached", limit_type: "portal_self_service",
      }), { status: allowed ? 200 : 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    default:
      return errorResponse("Unknown limit_type", 400);
  }

  if (limit === null) {
    return okResponse({ allowed: true, current, limit: null });
  }

  const allowed = current < limit;
  return new Response(JSON.stringify({
    allowed, current, limit, limit_type,
    error: allowed ? undefined : "plan_limit_reached",
    message: allowed ? undefined : `Plan limit reached: ${current}/${limit} ${limit_type}`,
    upgrade_url: "/admin/subscription",
  }), { status: allowed ? 200 : 402, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}));
