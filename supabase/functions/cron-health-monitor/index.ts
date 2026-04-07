import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("cron-health-monitor", async () => {
  const supabase = adminClient();

  const { data: jobs, error } = await supabase
    .from("cron_job_health")
    .select("*");

  if (error) throw error;

  const now = new Date();
  const alerts: string[] = [];

  for (const job of jobs || []) {
    const toleranceMs = job.expected_interval_minutes * 1.3 * 60 * 1000;
    const lastRun = job.last_run_at ? new Date(job.last_run_at) : null;
    const timeSinceRun = lastRun ? now.getTime() - lastRun.getTime() : Infinity;

    let newStatus = job.status;

    if (job.consecutive_failures >= 3) {
      newStatus = "failed";
      alerts.push(`CRITICAL: ${job.job_name} has ${job.consecutive_failures} consecutive failures`);
    } else if (timeSinceRun > toleranceMs && lastRun) {
      newStatus = "degraded";
      alerts.push(`WARNING: ${job.job_name} overdue by ${Math.round((timeSinceRun - toleranceMs) / 60000)} minutes`);
    } else if (job.status === "unknown" && !lastRun) {
      newStatus = "unknown";
    }

    if (newStatus !== job.status) {
      await supabase.from("cron_job_health").update({ status: newStatus }).eq("id", job.id);
    }

    if (lastRun) {
      const nextExpected = new Date(lastRun.getTime() + job.expected_interval_minutes * 60 * 1000);
      await supabase.from("cron_job_health").update({ next_expected_run_at: nextExpected.toISOString() }).eq("id", job.id);
    }
  }

  for (const alert of alerts.filter(a => a.startsWith("CRITICAL"))) {
    await supabase.from("audit_logs").insert({
      entity_type: "system",
      action: "sys.cron_job_failed",
      action_description: alert,
      actor_type: "system",
      source: "cron-health-monitor",
      criticality: "critical",
    });
  }

  return okResponse({ success: true, jobs_checked: (jobs || []).length, alerts });
}));
