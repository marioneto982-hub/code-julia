import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

const JOB_NAME = "promise-reminder";

function zapiBaseUrl(): string {
  const instanceId = Deno.env.get("ZAPI_INSTANCE_ID");
  const token = Deno.env.get("ZAPI_TOKEN");
  if (!instanceId || !token) throw new Error("ZAPI not configured");
  return `https://api.z-api.io/instances/${instanceId}/token/${token}`;
}

function zapiHeaders(): Record<string, string> {
  return { "Client-Token": Deno.env.get("ZAPI_CLIENT_TOKEN")!, "Content-Type": "application/json" };
}

async function sendWhatsApp(phone: string, message: string) {
  try {
    await fetch(`${zapiBaseUrl()}/send-text`, {
      method: "POST",
      headers: zapiHeaders(),
      body: JSON.stringify({ phone, message }),
    });
  } catch (e) {
    console.error("Z-API send failed:", e);
  }
}

Deno.serve(guardedHandler("promise-reminder", async () => {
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

    const { data: promises, error } = await supabase
      .from("case_promises")
      .select(`
        id, case_id, promised_value, promised_date, status, tenant_id,
        collection_cases(id, debtor_id, total_debt, debtors(name, phone_primary))
      `)
      .eq("status", "active")
      .eq("promised_date", today)
      .limit(100) as any;

    if (error) throw error;

    let sent = 0;
    let alerts = 0;

    for (const promise of (promises || [])) {
      const debtor = promise.collection_cases?.debtors;
      if (!debtor?.phone_primary) continue;

      const firstName = (debtor.name || "").split(" ")[0] || "Cliente";
      const value = promise.promised_value?.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) || "0,00";

      const msg = `Oi ${firstName}, tudo bem? Hoje é o dia que você reservou pra resolver aquela conta de R$ ${value}. Posso te mandar o link agora?`;
      await sendWhatsApp(debtor.phone_primary, msg);

      await supabase.from("case_interactions").insert({
        tenant_id: promise.tenant_id, case_id: promise.case_id,
        channel: "whatsapp", emitter_type: "ai", emitter_name: "Julia",
        content: msg, content_type: "text", delivery_status: "sent",
        interaction_classification: "promise_reminder",
      });
      sent++;

      await supabase.from("notifications").insert({
        tenant_id: promise.tenant_id,
        title: `Promessa vence hoje: ${debtor.name}`,
        message: `Promessa de R$ ${value} de ${debtor.name} vence hoje. Lembrete automático enviado via WhatsApp.`,
        type: "promise_due", priority: "medium",
        reference_type: "promise", reference_id: promise.id, read: false,
      });
      alerts++;
    }

    await supabase.from("cron_job_health").update({
      last_success_at: new Date().toISOString(),
      consecutive_failures: 0,
      status: "healthy",
      total_runs: (cronJob?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({ ok: true, sent, alerts, total: (promises || []).length });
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
