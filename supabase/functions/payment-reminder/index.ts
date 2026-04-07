import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";
import { sendText, formatPhone, formatCurrencyBR, todayBRT } from "../_shared/zapi.ts";

const JOB_NAME = "payment-reminder";

function ehDiaUtil(): boolean {
  const now = new Date();
  const brDate = new Date(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const day = brDate.getDay();
  return day !== 0 && day !== 6;
}

function getTomorrowBR(): string {
  const now = new Date();
  const brNow = new Date(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  brNow.setDate(brNow.getDate() + 1);
  return brNow.toISOString().split('T')[0];
}

serve(guardedHandler("payment-reminder", async () => {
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
    if (!ehDiaUtil()) {
      await sb.from("cron_job_health").update({
        last_success_at: new Date().toISOString(),
        consecutive_failures: 0,
        status: "healthy",
        total_runs: (cronJob?.total_runs || 0) + 1,
      }).eq("job_name", JOB_NAME);
      return okResponse({ skipped: true, reason: 'not_business_day' });
    }

    const tomorrow = getTomorrowBR();

    const { data: payments } = await sb.from('asaas_payments')
      .select('*, debtors:devedor_id(name, phone_primary)')
      .eq('status', 'pendente')
      .eq('vencimento', tomorrow)
      .lt('reminder_count', 3);

    if (!payments || payments.length === 0) {
      await sb.from("cron_job_health").update({
        last_success_at: new Date().toISOString(),
        consecutive_failures: 0,
        status: "healthy",
        total_runs: (cronJob?.total_runs || 0) + 1,
      }).eq("job_name", JOB_NAME);
      return okResponse({ sent: 0 });
    }

    let sent = 0;
    for (const p of payments) {
      const debtor = p.debtors as any;
      const phone = debtor?.phone_primary;
      if (!phone) continue;

      const nome = debtor?.name || 'Senhor(a)';
      const valor = Number(p.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

      try {
        const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
        await fetch(fnUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
          body: JSON.stringify({
            action: 'send', phone, tenant_id: p.tenant_id, case_id: p.caso_id,
            message: `Sr./Sra. ${nome}, lembrando que amanhã vence seu pagamento de ${valor}. 💳 Código PIX ainda válido: ${p.pix_copia_cola || '[acesse o link de pagamento]'}`,
          }),
        });
        await sb.from('asaas_payments').update({ reminder_count: p.reminder_count + 1 }).eq('id', p.id);
        sent++;
      } catch (e) {
        console.error(`Reminder failed for payment ${p.id}:`, e);
      }
    }

    // ── case_charges: lembrete no dia do vencimento ──
    let caseChargeSent = 0;
    try {
      const today = todayBRT();
      const { data: charges } = await sb
        .from("case_charges")
        .select("*, debtors:debtor_id(id, name, phone_primary)")
        .eq("status", "pending")
        .eq("due_date", today);

      if (charges && charges.length > 0) {
        for (const c of charges) {
          const cd = (c as any).debtors;
          const phone = cd?.phone_primary;
          if (!phone) continue;

          // Verificar se já enviou lembrete hoje
          const { count } = await sb
            .from("case_interactions")
            .select("id", { count: "exact", head: true })
            .eq("case_id", c.case_id)
            .eq("emitter_type", "system")
            .eq("channel", "whatsapp")
            .gte("created_at", today + "T00:00:00-03:00")
            .lt("created_at", today + "T23:59:59-03:00")
            .ilike("content", "%lembrete%vence hoje%");

          if ((count ?? 0) > 0) continue;

          const nome = cd?.name || "Senhor(a)";
          const valor = formatCurrencyBR(Number(c.amount));
          const link = c.invoice_url || c.pix_payload || "";

          try {
            await sendText(
              formatPhone(phone),
              `Olá ${nome}! Lembrando que sua dívida de ${valor} vence hoje.\nPague agora: ${link}`,
            );

            await sb.from("case_interactions").insert({
              tenant_id: c.tenant_id,
              case_id: c.case_id,
              channel: "whatsapp",
              emitter_type: "system",
              emitter_name: "payment-reminder",
              content: `Lembrete: ${valor} vence hoje. Link enviado.`,
              content_type: "text",
              delivery_status: "sent",
              metadata: { case_charge_id: c.id, reminder_type: "due_today" },
            });

            await sb.from("integration_logs").insert({
              tenant_id: c.tenant_id,
              integration_type: "zapi",
              adapter_used: "send-text",
              is_mock: false,
              method_called: "send-text",
              status: "success",
              case_id: c.case_id,
              debtor_id: cd?.id,
              reference_entity_type: "case_charge",
              reference_entity_id: c.id,
              edge_function_name: JOB_NAME,
              triggered_by_type: "system",
              occurred_at: new Date().toISOString(),
            });

            caseChargeSent++;
          } catch (e) {
            console.error(`payment-reminder: case_charge ${c.id} failed:`, e);
            await sb.from("integration_logs").insert({
              tenant_id: c.tenant_id,
              integration_type: "zapi",
              adapter_used: "send-text",
              is_mock: false,
              method_called: "send-text",
              status: "error",
              error_message: e instanceof Error ? e.message : String(e),
              case_id: c.case_id,
              debtor_id: cd?.id,
              reference_entity_type: "case_charge",
              reference_entity_id: c.id,
              edge_function_name: JOB_NAME,
              triggered_by_type: "system",
              occurred_at: new Date().toISOString(),
            }).then(() => {}).catch(() => {});
          }
        }
      }
    } catch (e) {
      console.error("payment-reminder: case_charges block failed:", e);
    }

    await sb.from("cron_job_health").update({
      last_success_at: new Date().toISOString(),
      consecutive_failures: 0,
      status: "healthy",
      total_runs: (cronJob?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({ sent, caseChargeSent });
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
