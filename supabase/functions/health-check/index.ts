import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("health-check", async () => {
  const supabase = adminClient();

  const { data: jobs, error } = await supabase
    .from("cron_job_health")
    .select("job_name, status, last_success_at, consecutive_failures, expected_interval_minutes, last_run_at");

  if (error) throw error;

  const jobStatuses: Record<string, string> = {};
  let overallStatus = "healthy";

  for (const job of jobs || []) {
    jobStatuses[job.job_name] = job.status;
    if (job.status === "failed") {
      overallStatus = "failed";
    } else if (job.status === "degraded" && overallStatus !== "failed") {
      overallStatus = "degraded";
    }
  }

  // BUG-INF-01: validate critical secrets are configured
  const criticalSecrets: Record<string, boolean> = {
    ENCRYPTION_KEY: !!Deno.env.get("ENCRYPTION_KEY")?.trim(),
    SUPABASE_URL: !!Deno.env.get("SUPABASE_URL"),
    SUPABASE_SERVICE_ROLE_KEY: !!Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    ZAPI_INSTANCE_ID: !!Deno.env.get("ZAPI_INSTANCE_ID"),
    ZAPI_TOKEN: !!Deno.env.get("ZAPI_TOKEN"),
    ZAPI_CLIENT_TOKEN: !!Deno.env.get("ZAPI_CLIENT_TOKEN"),
  };

  const missingSecrets = Object.entries(criticalSecrets)
    .filter(([, configured]) => !configured)
    .map(([name]) => name);

  if (missingSecrets.length > 0) {
    overallStatus = "degraded";
    console.error(JSON.stringify({
      origin: "health-check",
      error: "missing_critical_secrets",
      missing: missingSecrets,
      ts: new Date().toISOString(),
    }));
  }

  return okResponse({
    status: overallStatus,
    timestamp: new Date().toISOString(),
    api_version: "1.0.0",
    jobs: jobStatuses,
    secrets: criticalSecrets,
    missing_secrets: missingSecrets,
  });
}));
