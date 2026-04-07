import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

const JOB_NAME = "cron-health-monitor";

/**
 * Canonical list of all scheduled cron jobs.
 * The monitor upserts these rows on every run so the health table stays
 * in sync even if a migration was skipped.
 * expected_interval_minutes is the nominal cadence; tolerance = × 1.3.
 */
const KNOWN_JOBS: Array<{ job_name: string; expected_interval_minutes: number }> = [
  { job_name: "boleto-cron",                   expected_interval_minutes: 30    },
  { job_name: "promise-breach-check",          expected_interval_minutes: 120   },
  { job_name: "promise-reminder",              expected_interval_minutes: 1440  },
  { job_name: "payment-reminder",              expected_interval_minutes: 1440  },
  { job_name: "overdue-handler",               expected_interval_minutes: 1440  },
  { job_name: "overdue-auto-charge",           expected_interval_minutes: 1440  }, // ← NEW
  { job_name: "daily-ai-report",               expected_interval_minutes: 1440  },
  { job_name: "daily-productivity-snapshot",   expected_interval_minutes: 1440  },
  { job_name: "daily-usage-metrics",           expected_interval_minutes: 1440  },
  { job_name: "idempotency-cleanup",           expected_interval_minutes: 15    },
  { job_name: "rate-limit-cleanup",            expected_interval_minutes: 10    },
  { job_name: "sla-monitor",                   expected_interval_minutes: 60    },
  { job_name: "cron-health-monitor",           expected_interval_minutes: 30    },
  { job_name: "removal-deadline-monitor",      expected_interval_minutes: 1440  },
  { job_name: "monthly-commission-report",     expected_interval_minutes: 43200 },
];

Deno.serve(guardedHandler("cron-health-monitor", async () => {
  const supabase = adminClient();

  // Self-heal: ensure every known job has a health row (idempotent upsert)
  for (const job of KNOWN_JOBS) {
    await supabase.from("cron_job_health")
      .upsert({ job_name: job.job_name, expected_interval_minutes: job.expected_interval_minutes, status: "unknown" },
               { onConflict: "job_name", ignoreDuplicates: true });
  }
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
    const { data: jobs, error } = await supabase
      .from("cron_job_health")
      .select("*");

    if (error) throw error;

    const now = new Date();
    const alerts: string[] = [];

    for (const job of jobs || []) {
      if (job.job_name === JOB_NAME) continue;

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

    await supabase.from("cron_job_health").update({
      last_success_at: new Date().toISOString(),
      consecutive_failures: 0,
      status: "healthy",
      total_runs: (cronJob?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({ success: true, jobs_checked: (jobs || []).length, alerts });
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
