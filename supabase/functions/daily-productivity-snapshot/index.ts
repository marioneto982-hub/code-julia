import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

const JOB_NAME = "daily-productivity-snapshot";

Deno.serve(guardedHandler("daily-productivity-snapshot", async () => {
  const supabase = adminClient();

  const { data: job } = await supabase.from("cron_job_health").select("total_runs, consecutive_failures").eq("job_name", JOB_NAME).single();
  await supabase.from("cron_job_health").update({ last_run_at: new Date().toISOString(), status: "running" }).eq("job_name", JOB_NAME);

  try {
    const today = new Date().toISOString().split("T")[0];
    const todayStart = `${today}T00:00:00Z`;
    const todayEnd = `${today}T23:59:59Z`;

    const { data: operators } = await supabase.from("profiles").select("user_id, tenant_id").not("user_id", "is", null);
    let snapshots_created = 0;

    for (const op of operators || []) {
      const { count: contactsCount } = await supabase.from("case_contacts").select("id", { count: "exact", head: true }).eq("created_by", op.user_id).gte("contacted_at", todayStart).lte("contacted_at", todayEnd);
      const { count: agreementsCount } = await supabase.from("case_agreements").select("id", { count: "exact", head: true }).eq("created_by", op.user_id).gte("created_at", todayStart).lte("created_at", todayEnd);
      const { count: promisesCount } = await supabase.from("case_promises").select("id", { count: "exact", head: true }).eq("created_by", op.user_id).gte("created_at", todayStart).lte("created_at", todayEnd);

      const { error } = await supabase.from("productivity_snapshots").upsert({
        snapshot_date: today, operator_id: op.user_id, company_id: op.tenant_id,
        contacts_made: contactsCount || 0, proposals_sent: 0, agreements_closed: agreementsCount || 0,
        promises_registered: promisesCount || 0, value_recovered: 0, cases_processed: contactsCount || 0, sla_compliance_rate: 0,
      }, { onConflict: "snapshot_date,operator_id,wallet_id,company_id" });
      if (!error) snapshots_created++;
    }

    await supabase.from("cron_job_health").update({
      last_success_at: new Date().toISOString(), consecutive_failures: 0, status: "healthy", total_runs: (job?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({ snapshots_created });
  } catch (err) {
    const failures = (job?.consecutive_failures || 0) + 1;
    await supabase.from("cron_job_health").update({
      last_failure_at: new Date().toISOString(), last_failure_error: String(err).slice(0, 500),
      consecutive_failures: failures, status: failures >= 3 ? "failed" : "degraded", total_runs: (job?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);
    throw err;
  }
}));
