import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("idempotency-cleanup", async () => {
  const supabase = adminClient();

  const { data: deleted, error } = await supabase
    .from("idempotency_keys")
    .delete()
    .lt("expires_at", new Date().toISOString())
    .select("id");
  const count = deleted?.length ?? 0;

  if (error) throw error;

  const { data: job } = await supabase
    .from("cron_job_health")
    .select("total_runs")
    .eq("job_name", "idempotency-cleanup")
    .single();

  if (job) {
    await supabase.from("cron_job_health").update({
      last_run_at: new Date().toISOString(),
      last_success_at: new Date().toISOString(),
      consecutive_failures: 0,
      status: "healthy",
      total_runs: (job.total_runs || 0) + 1,
    }).eq("job_name", "idempotency-cleanup");
  }

  return okResponse({ success: true, cleaned: count || 0 });
}));
