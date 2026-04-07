import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

const JOB_NAME = "daily-usage-metrics";

Deno.serve(guardedHandler("daily-usage-metrics", async () => {
  const supabase = adminClient();
  const { data: cronJob } = await supabase
    .from("cron_job_health")
    .select("total_runs, consecutive_failures")
    .eq("job_name", JOB_NAME)
    .maybeSingle();

  await supabase
    .from("cron_job_health")
    .update({ last_run_at: new Date().toISOString(), status: "running" })
    .eq("job_name", JOB_NAME);

  try {
    const today = new Date().toISOString().split("T")[0];
    const monthStart = today.slice(0, 7) + "-01";

    const { data: tenants } = await supabase.from("tenants").select("id");
    if (!tenants) {
      await supabase.from("cron_job_health").update({
        last_success_at: new Date().toISOString(),
        consecutive_failures: 0,
        status: "healthy",
        total_runs: (cronJob?.total_runs || 0) + 1,
      }).eq("job_name", JOB_NAME);
      return okResponse({ message: "No tenants found" });
    }

    let processed = 0;
    const alerts: string[] = [];

    for (const tenant of tenants) {
      const { count: activeCases } = await supabase.from("collection_cases").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id).not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)");
      const { count: operators } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id);
      const { count: wallets } = await supabase.from("client_portfolios").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id).neq("status", "arquivada");
      const { count: imports } = await supabase.from("import_batches").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id).gte("created_at", monthStart);
      const { count: aiSessions } = await supabase.from("ai_sessions").select("id", { count: "exact", head: true }).eq("tenant_id", tenant.id).gte("created_at", monthStart);

      await supabase.from("usage_metrics").upsert({
        company_id: tenant.id, metric_date: today, active_cases_count: activeCases || 0,
        operators_count: operators || 0, wallets_count: wallets || 0,
        imports_this_month: imports || 0, ai_sessions_this_month: aiSessions || 0,
      }, { onConflict: "company_id,metric_date" });

      const { data: subscription } = await supabase.from("company_subscriptions").select("*, plan:saas_plans(*)").eq("company_id", tenant.id).single();
      if (subscription?.plan) {
        const plan = subscription.plan;
        const exceeded: string[] = [];
        if (plan.max_active_cases && (activeCases || 0) > plan.max_active_cases) exceeded.push("cases");
        if (plan.max_operators && (operators || 0) > plan.max_operators) exceeded.push("operators");
        if (plan.max_wallets && (wallets || 0) > plan.max_wallets) exceeded.push("wallets");
        if (plan.max_imports_per_month && (imports || 0) > plan.max_imports_per_month) exceeded.push("imports");
        if (plan.ai_sessions_per_month && (aiSessions || 0) > plan.ai_sessions_per_month) exceeded.push("ai_sessions");

        if (exceeded.length > 0) {
          alerts.push(`Tenant ${tenant.id} exceeded: ${exceeded.join(", ")}`);
          await supabase.from("audit_logs").insert({
            tenant_id: tenant.id, entity_type: "subscription", action: "plan.limit_exceeded",
            action_description: `Plan limits exceeded: ${exceeded.join(", ")}`,
            actor_type: "system", source: "cron", criticality: "high",
          });
        }
      }
      processed++;
    }

    await supabase.from("cron_job_health").update({
      last_success_at: new Date().toISOString(),
      consecutive_failures: 0,
      status: "healthy",
      total_runs: (cronJob?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({ processed, alerts });
  } catch (err) {
    const failures = (cronJob?.consecutive_failures || 0) + 1;
    await supabase.from("cron_job_health").update({
      last_failure_at: new Date().toISOString(),
      last_failure_error: String(err).slice(0, 500),
      consecutive_failures: failures,
      status: failures >= 3 ? "failed" : "degraded",
      total_runs: (cronJob?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);
    throw err;
  }
}));
