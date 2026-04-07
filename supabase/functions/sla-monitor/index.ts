import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

const JOB_NAME = "sla-monitor";

async function createViolation(supabase: any, params: {
  case_id: string; wallet_id: string; sla_config_id: string; tenant_id: string;
  violation_type: string; expected_by: string; violated_at: string; hours_overdue: number;
}) {
  const { data: existing } = await supabase
    .from("sla_violations")
    .select("id")
    .eq("case_id", params.case_id)
    .eq("violation_type", params.violation_type)
    .eq("resolved", false)
    .limit(1);

  if (existing?.length) return false;

  await supabase.from("sla_violations").insert({
    case_id: params.case_id,
    wallet_id: params.wallet_id,
    sla_config_id: params.sla_config_id,
    tenant_id: params.tenant_id,
    violation_type: params.violation_type,
    expected_by: params.expected_by,
    violated_at: params.violated_at,
    hours_overdue: Math.round(params.hours_overdue * 100) / 100,
  });
  return true;
}

Deno.serve(guardedHandler("sla-monitor", async () => {
  const supabase = adminClient();

  const { data: job } = await supabase.from("cron_job_health").select("total_runs, consecutive_failures").eq("job_name", JOB_NAME).single();
  await supabase.from("cron_job_health").update({ last_run_at: new Date().toISOString(), status: "running" }).eq("job_name", JOB_NAME);

  try {
    const { data: configs } = await supabase.from("sla_configs").select("*").eq("active", true);
    if (!configs?.length) {
      await supabase.from("cron_job_health").update({ last_success_at: new Date().toISOString(), consecutive_failures: 0, status: "healthy", total_runs: (job?.total_runs || 0) + 1 }).eq("job_name", JOB_NAME);
      return okResponse({ message: "No active SLA configs" });
    }

    let violations_created = 0;
    const now = new Date();

    for (const config of configs) {
      const tenantId = config.tenant_id;

      // Check 1: First contact overdue
      const firstContactThreshold = new Date(now.getTime() - config.first_contact_hours * 3600000);
      const { data: casesNoContact } = await supabase
        .from("collection_cases")
        .select("id, tenant_id")
        .eq("portfolio_id", config.wallet_id)
        .lte("created_at", firstContactThreshold.toISOString())
        .in("stage", ["novo", "contato_inicial", "imported"]);

      for (const c of casesNoContact || []) {
        const { data: contacts } = await supabase.from("case_contacts").select("id").eq("case_id", c.id).limit(1);
        if (!contacts?.length) {
          if (await createViolation(supabase, {
            case_id: c.id, wallet_id: config.wallet_id, sla_config_id: config.id,
            tenant_id: tenantId || c.tenant_id,
            violation_type: "first_contact_overdue",
            expected_by: firstContactThreshold.toISOString(),
            violated_at: now.toISOString(),
            hours_overdue: (now.getTime() - firstContactThreshold.getTime()) / 3600000,
          })) violations_created++;
        }
      }

      // Check 2: Weekly attempts insufficient
      const weekStart = new Date(now);
      weekStart.setDate(weekStart.getDate() - weekStart.getDay());
      weekStart.setHours(0, 0, 0, 0);
      if (now.getDay() >= 5) {
        const { data: activeCases } = await supabase
          .from("collection_cases")
          .select("id, tenant_id")
          .eq("portfolio_id", config.wallet_id)
          .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
          .limit(500);

        for (const c of activeCases || []) {
          const { count } = await supabase.from("case_contacts").select("id", { count: "exact", head: true }).eq("case_id", c.id).gte("contacted_at", weekStart.toISOString());
          if ((count || 0) < config.min_weekly_attempts) {
            if (await createViolation(supabase, {
              case_id: c.id, wallet_id: config.wallet_id, sla_config_id: config.id,
              tenant_id: tenantId || c.tenant_id,
              violation_type: "weekly_attempts_insufficient",
              expected_by: now.toISOString(),
              violated_at: now.toISOString(),
              hours_overdue: 0,
            })) violations_created++;
          }
        }
      }

      // Check 3: Max days without contact
      const maxDaysThreshold = new Date(now.getTime() - config.max_days_without_contact * 86400000);
      const { data: staleCases } = await supabase
        .from("collection_cases")
        .select("id, tenant_id, last_contact_at")
        .eq("portfolio_id", config.wallet_id)
        .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
        .lt("last_contact_at", maxDaysThreshold.toISOString());

      for (const c of staleCases || []) {
        const daysSince = (now.getTime() - new Date(c.last_contact_at).getTime()) / 86400000;
        if (await createViolation(supabase, {
          case_id: c.id, wallet_id: config.wallet_id, sla_config_id: config.id,
          tenant_id: tenantId || c.tenant_id,
          violation_type: "max_days_without_contact_exceeded",
          expected_by: maxDaysThreshold.toISOString(),
          violated_at: now.toISOString(),
          hours_overdue: daysSince * 24,
        })) violations_created++;
      }

      // Check 4: Promise follow-up overdue
      const promiseFollowupThreshold = new Date(now.getTime() - config.promise_follow_up_hours * 3600000);
      const { data: overduePromises } = await supabase
        .from("payment_promises")
        .select("id, case_id, tenant_id, promised_date")
        .eq("status", "active")
        .eq("tenant_id", tenantId)
        .lt("promised_date", promiseFollowupThreshold.toISOString());

      for (const p of overduePromises || []) {
        const { data: followup } = await supabase.from("case_contacts").select("id").eq("case_id", p.case_id).gte("contacted_at", p.promised_date).limit(1);
        if (!followup?.length) {
          if (await createViolation(supabase, {
            case_id: p.case_id, wallet_id: config.wallet_id, sla_config_id: config.id,
            tenant_id: tenantId || p.tenant_id,
            violation_type: "promise_follow_up_overdue",
            expected_by: new Date(new Date(p.promised_date).getTime() + config.promise_follow_up_hours * 3600000).toISOString(),
            violated_at: now.toISOString(),
            hours_overdue: (now.getTime() - new Date(p.promised_date).getTime()) / 3600000,
          })) violations_created++;
        }
      }

      // Check 5: Handoff response overdue
      const handoffThreshold = new Date(now.getTime() - config.handoff_response_hours * 3600000);
      const { data: waitingHandoffs } = await supabase
        .from("ai_handoff_summaries")
        .select("id, case_id, tenant_id, created_at")
        .eq("human_status", "waiting")
        .eq("tenant_id", tenantId)
        .lt("created_at", handoffThreshold.toISOString());

      for (const h of waitingHandoffs || []) {
        if (await createViolation(supabase, {
          case_id: h.case_id, wallet_id: config.wallet_id, sla_config_id: config.id,
          tenant_id: tenantId || h.tenant_id,
          violation_type: "handoff_response_overdue",
          expected_by: new Date(new Date(h.created_at).getTime() + config.handoff_response_hours * 3600000).toISOString(),
          violated_at: now.toISOString(),
          hours_overdue: (now.getTime() - new Date(h.created_at).getTime()) / 3600000,
        })) violations_created++;
      }
    }

    await supabase.from("cron_job_health").update({
      last_success_at: now.toISOString(),
      consecutive_failures: 0,
      status: "healthy",
      total_runs: (job?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({ violations_created });
  } catch (err) {
    const failures = (job?.consecutive_failures || 0) + 1;
    await supabase.from("cron_job_health").update({
      last_failure_at: new Date().toISOString(),
      last_failure_error: String(err).slice(0, 500),
      consecutive_failures: failures,
      status: failures >= 3 ? "failed" : "degraded",
      total_runs: (job?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);
    throw err;
  }
}));
