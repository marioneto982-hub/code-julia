import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

const JOB_NAME = "boleto-cron";

Deno.serve(guardedHandler("boleto-cron", async (req) => {
  const sb = adminClient();
  const { data: cronJob } = await sb
    .from("cron_job_health")
    .select("total_runs, consecutive_failures")
    .eq("job_name", JOB_NAME)
    .maybeSingle();

  await sb
    .from("cron_job_health")
    .update({ last_run_at: new Date().toISOString(), status: "running" })
    .eq("job_name", JOB_NAME);

  try {
    const body = await req.json().catch(() => ({}));
    const job = body.job || 'all';
    const results: Record<string, any> = {};

    if (job === 'all' || job === 'overdue_days_update') results.overdue_days = await updateOverdueDays(sb);
    if (job === 'all' || job === 'overdue_detection') results.overdue_detection = await detectOverdue(sb);
    if (job === 'all' || job === 'collection_reentry') results.collection_reentry = await checkCollectionReentry(sb);

    await sb.from("cron_job_health").update({
      last_success_at: new Date().toISOString(),
      consecutive_failures: 0,
      status: "healthy",
      total_runs: (cronJob?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({ ok: true, results });
  } catch (err) {
    const failures = (cronJob?.consecutive_failures || 0) + 1;
    await sb.from("cron_job_health").update({
      last_failure_at: new Date().toISOString(),
      last_failure_error: String(err).slice(0, 500),
      consecutive_failures: failures,
      status: failures >= 3 ? "failed" : "degraded",
      total_runs: (cronJob?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);
    throw err;
  }
}));

async function updateOverdueDays(sb: any) {
  const { data: overdue } = await sb.from('boletos')
    .select('id, overdue_since').eq('status', 'overdue').not('overdue_since', 'is', null);
  let updated = 0;
  for (const b of (overdue || [])) {
    const days = Math.floor((Date.now() - new Date(b.overdue_since).getTime()) / 86400000);
    await sb.from('boletos').update({ overdue_days: days }).eq('id', b.id);
    updated++;
  }
  return { updated };
}

async function detectOverdue(sb: any) {
  const today = new Date().toISOString().split('T')[0];
  const { data: boletos } = await sb.from('boletos')
    .select('id, tenant_id, boleto_number, status, due_date, installment_id')
    .in('status', ['issued', 'sent', 'viewed']).lt('due_date', today);
  let detected = 0;
  for (const b of (boletos || [])) {
    const days = Math.floor((Date.now() - new Date(b.due_date).getTime()) / 86400000);
    await sb.from('boletos').update({ status: 'overdue', overdue_since: b.due_date, overdue_days: days }).eq('id', b.id);
    await sb.from('boleto_events').insert({
      boleto_id: b.id, tenant_id: b.tenant_id, event_type: 'overdue_detected',
      description: `Boleto ${b.boleto_number} vencido em ${b.due_date}`,
      previous_status: b.status, new_status: 'overdue', performer_type: 'system',
    });
    if (b.installment_id) {
      await sb.from('neg_installments').update({ status: 'overdue' }).eq('id', b.installment_id);
    }
    detected++;
  }
  return { detected };
}

async function checkCollectionReentry(sb: any) {
  const { data: configs } = await sb.from('boleto_alert_config').select('*');
  const cfgMap = new Map((configs || []).map((c: any) => [c.tenant_id, c]));

  const { data: overdue } = await sb.from('boletos')
    .select('id, tenant_id, boleto_number, overdue_days, case_id, agreement_id, collection_reentry_triggered')
    .eq('status', 'overdue').eq('collection_reentry_triggered', false);

  let triggered = 0;
  for (const b of (overdue || [])) {
    const cfg = cfgMap.get(b.tenant_id) as any;
    const threshold = cfg?.collection_reentry_after_days || 3;
    if ((b.overdue_days || 0) >= threshold) {
      await sb.from('boletos').update({
        collection_reentry_triggered: true, collection_reentry_at: new Date().toISOString(),
      }).eq('id', b.id);
      await sb.from('boleto_events').insert({
        boleto_id: b.id, tenant_id: b.tenant_id, event_type: 'collection_reentry_triggered',
        description: `Reentrada de cobrança após ${b.overdue_days}d de atraso`,
        performer_type: 'system', metadata: { overdue_days: b.overdue_days, threshold },
      });
      await sb.from('case_alerts').insert({
        case_id: b.case_id, tenant_id: b.tenant_id, type: 'boleto_overdue',
        message: `Boleto ${b.boleto_number} vencido há ${b.overdue_days} dias — cobrança reativada`,
      });
      triggered++;
    }
  }
  return { triggered };
}
