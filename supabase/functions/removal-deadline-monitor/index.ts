import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("removal-deadline-monitor", async () => {
  const supabase = adminClient();
  const jobName = "removal-deadline-monitor";

  await supabase.from("cron_job_health").update({
    status: "running",
    last_run_at: new Date().toISOString(),
  }).eq("job_name", jobName);

  const today = new Date().toISOString().split("T")[0];

  const { data: overdue } = await supabase
    .from("negativation_records")
    .select("id, negativation_number, case_id, debtor_id, tenant_id, removal_deadline, payment_received_at")
    .eq("status", "payment_received")
    .lt("removal_deadline", today);

  let alertCount = 0;
  for (const rec of overdue || []) {
    await supabase.from("notifications").insert({
      tenant_id: rec.tenant_id,
      title: "⚠️ Prazo legal de remoção ultrapassado",
      message: `Negativação ${rec.negativation_number} deveria ter sido removida até ${rec.removal_deadline}. Remoção após o prazo gera responsabilidade legal.`,
      type: "legal_deadline",
      priority: "urgent",
      reference_type: "negativation",
      reference_id: rec.id,
    });

    await supabase.from("audit_logs").insert({
      tenant_id: rec.tenant_id,
      entity_type: "negativation",
      entity_id: rec.id,
      action: "sys.legal_deadline_exceeded",
      action_description: `Prazo legal de remoção de negativação ${rec.negativation_number} ultrapassado`,
      actor_type: "system",
      source: "cron",
      criticality: "critical",
      case_id: rec.case_id,
      debtor_id: rec.debtor_id,
    });
    alertCount++;
  }

  const twoDaysFromNow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
  const { data: soonExpiring } = await supabase
    .from("negativation_records")
    .select("id, negativation_number, tenant_id, removal_deadline")
    .eq("status", "payment_received")
    .gte("removal_deadline", today)
    .lte("removal_deadline", twoDaysFromNow);

  for (const rec of soonExpiring || []) {
    await supabase.from("notifications").insert({
      tenant_id: rec.tenant_id,
      title: "Prazo de remoção próximo",
      message: `Negativação ${rec.negativation_number} deve ser removida até ${rec.removal_deadline}.`,
      type: "reminder",
      priority: "high",
      reference_type: "negativation",
      reference_id: rec.id,
    });
  }

  await supabase.from("cron_job_health").update({
    status: "healthy",
    last_success_at: new Date().toISOString(),
    consecutive_failures: 0,
    last_result: { alerts: alertCount, soon_expiring: soonExpiring?.length ?? 0 },
  }).eq("job_name", jobName);

  return okResponse({ success: true, alerts: alertCount });
}));
