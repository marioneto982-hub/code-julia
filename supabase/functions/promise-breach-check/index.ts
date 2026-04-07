import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

const JOB_NAME = "promise-breach-check";

Deno.serve(guardedHandler("promise-breach-check", async () => {
  const supabase = adminClient();

  const { data: job } = await supabase.from("cron_job_health").select("total_runs, consecutive_failures").eq("job_name", JOB_NAME).single();
  await supabase.from("cron_job_health").update({ last_run_at: new Date().toISOString(), status: "running" }).eq("job_name", JOB_NAME);

  try {
    const today = new Date().toISOString().split("T")[0];
    const results = { alerts_sent: 0, breaches_detected: 0 };

    // D-2 alerts
    const d2 = new Date(); d2.setDate(d2.getDate() + 2);
    const d2str = d2.toISOString().split("T")[0];
    const { data: d2promises } = await supabase
      .from("payment_promises")
      .select("id, case_id, tenant_id, promised_value, promised_date")
      .eq("status", "active").eq("promised_date", d2str).eq("alert_sent_48h", false);

    for (const p of d2promises || []) {
      await supabase.from("payment_promises").update({ alert_sent_48h: true }).eq("id", p.id);
      const { data: caseData } = await supabase.from("collection_cases").select("assigned_to, tenant_id").eq("id", p.case_id).single();
      if (caseData?.assigned_to) {
        await supabase.from("notifications").insert({
          user_id: caseData.assigned_to, tenant_id: caseData.tenant_id,
          notification_type: "promise_due_soon", title: "Promessa vence em 2 dias",
          body: `Promessa de R$ ${p.promised_value} vence em ${p.promised_date}`,
          priority: "medium", action_url: `/cases/${p.case_id}`,
          reference_type: "payment_promise", reference_id: p.id,
        });
        results.alerts_sent++;
      }
    }

    // D-1 alerts
    const d1 = new Date(); d1.setDate(d1.getDate() + 1);
    const d1str = d1.toISOString().split("T")[0];
    const { data: d1promises } = await supabase
      .from("payment_promises")
      .select("id, case_id, tenant_id, promised_value, promised_date")
      .eq("status", "active").eq("promised_date", d1str).eq("alert_sent_24h", false);

    for (const p of d1promises || []) {
      await supabase.from("payment_promises").update({ alert_sent_24h: true }).eq("id", p.id);
      const { data: caseData } = await supabase.from("collection_cases").select("assigned_to, tenant_id").eq("id", p.case_id).single();
      if (caseData?.assigned_to) {
        await supabase.from("notifications").insert({
          user_id: caseData.assigned_to, tenant_id: caseData.tenant_id,
          notification_type: "promise_due_tomorrow", title: "Promessa vence amanhã",
          body: `Promessa de R$ ${p.promised_value} vence amanhã (${p.promised_date})`,
          priority: "high", action_url: `/cases/${p.case_id}`,
          reference_type: "payment_promise", reference_id: p.id,
        });
        results.alerts_sent++;
      }
    }

    // D-day alerts
    const { data: todayPromises } = await supabase
      .from("payment_promises")
      .select("id, case_id, tenant_id, promised_value, promised_date")
      .eq("status", "active").eq("promised_date", today).eq("alert_sent_on_day", false);

    for (const p of todayPromises || []) {
      await supabase.from("payment_promises").update({ alert_sent_on_day: true }).eq("id", p.id);
      const { data: caseData } = await supabase.from("collection_cases").select("assigned_to, tenant_id").eq("id", p.case_id).single();
      if (caseData?.assigned_to) {
        await supabase.from("notifications").insert({
          user_id: caseData.assigned_to, tenant_id: caseData.tenant_id,
          notification_type: "promise_due_today", title: "Promessa vence hoje",
          body: `Promessa de R$ ${p.promised_value} vence hoje`,
          priority: "high", action_url: `/cases/${p.case_id}`,
          reference_type: "payment_promise", reference_id: p.id,
        });
        results.alerts_sent++;
      }
    }

    // Breach detection: overdue promises (payment_promises)
    const { data: overduePromises } = await supabase
      .from("payment_promises")
      .select("id, case_id, tenant_id, promised_value, promised_date")
      .eq("status", "active").lt("promised_date", today);

    for (const p of overduePromises || []) {
      await supabase.from("payment_promises").update({
        status: "broken", broken_at: new Date().toISOString(),
        broken_reason: "Prazo expirado sem pagamento confirmado",
        updated_at: new Date().toISOString(),
      }).eq("id", p.id);

      await supabase.from("negotiation_events").insert({
        tenant_id: p.tenant_id, case_id: p.case_id,
        event_type: "promise_broken",
        description: `Promessa de R$ ${p.promised_value} (${p.promised_date}) quebrada por expiração`,
        performer_type: "system",
      }).catch(() => {});

      const { data: caseData } = await supabase.from("collection_cases").select("assigned_to, tenant_id").eq("id", p.case_id).single();
      if (caseData?.assigned_to) {
        await supabase.from("notifications").insert({
          user_id: caseData.assigned_to, tenant_id: caseData.tenant_id,
          notification_type: "promise_broken", title: "Promessa quebrada",
          body: `Promessa de R$ ${p.promised_value} (${p.promised_date}) não foi cumprida`,
          priority: "urgent", action_url: `/cases/${p.case_id}`,
          reference_type: "payment_promise", reference_id: p.id,
        });
      }

      await supabase.from("audit_logs").insert({
        tenant_id: p.tenant_id, entity_type: "payment_promise", entity_id: p.id,
        action: "promise.broken",
        action_description: `Promessa de R$ ${p.promised_value} quebrada automaticamente`,
        actor_type: "system", source: "cron", criticality: "high", case_id: p.case_id,
      });

      results.breaches_detected++;
    }

    // Also check case_promises table
    const { data: overdueCasePromises } = await supabase
      .from("case_promises")
      .select("id, case_id, tenant_id, promised_value, promised_date")
      .eq("status", "active").lt("promised_date", today);

    for (const p of overdueCasePromises || []) {
      await supabase.from("case_promises").update({
        status: "broken", broken_at: new Date().toISOString(),
        broken_reason: "Prazo expirado sem pagamento confirmado",
        updated_at: new Date().toISOString(),
      }).eq("id", p.id);
      results.breaches_detected++;
    }

    await supabase.from("cron_job_health").update({
      last_success_at: new Date().toISOString(), consecutive_failures: 0,
      status: "healthy", total_runs: (job?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({ ok: true, ...results });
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
