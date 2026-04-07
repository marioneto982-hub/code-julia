import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, isAuthorizedInternal } from "../_shared/guardrails.ts";

const JOB_NAME = "overdue-handler";

function ehDiaUtil(): boolean {
  const now = new Date();
  const brDate = new Date(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const day = brDate.getDay();
  return day !== 0 && day !== 6;
}

function getTodayBR(): string {
  const now = new Date();
  const brNow = new Date(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  return brNow.toISOString().split('T')[0];
}

serve(guardedHandler("overdue-handler", async (req) => {
  // ── AUTH ──
  if (!isAuthorizedInternal(req)) {
    return okResponse({ ok: false, error: "unauthorized" });
  }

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
    const today = getTodayBR();

    // ── PASSO 1: Atualizar days_overdue e current_amount em TODAS as dívidas vencidas ──
    // Executado todo dia (inclusive fins de semana) para manter os valores precisos.
    // Fórmula: current_amount = original_amount * (1 + 0.004 * MAX(0, days_overdue - 2))
    // Carência de 2 dias; juros de 0,40%/dia após carência.
    const { data: debtUpdateResult, error: debtUpdateError } = await sb
      .rpc("update_debts_overdue", { p_today: today });

    if (debtUpdateError) {
      console.error("Erro ao atualizar dívidas:", debtUpdateError);
    }
    const debtsUpdated = typeof debtUpdateResult === "number" ? debtUpdateResult : 0;
    console.log(`Dívidas atualizadas (days_overdue + current_amount): ${debtsUpdated}`);

    // ── PASSO 2: Envio de lembretes WhatsApp (apenas dias úteis) ──
    if (!ehDiaUtil()) {
      await sb.from("cron_job_health").update({
        last_success_at: new Date().toISOString(),
        consecutive_failures: 0,
        status: "healthy",
        total_runs: (cronJob?.total_runs || 0) + 1,
      }).eq("job_name", JOB_NAME);
      return okResponse({ skipped_reminders: true, reason: "not_business_day", debts_updated: debtsUpdated });
    }

    const { data: payments } = await sb.from('asaas_payments')
      .select('*, debtors:devedor_id(name, phone_primary)')
      .in('status', ['pendente', 'vencido'])
      .lt('vencimento', today)
      .lt('reminder_count', 3);

    if (!payments || payments.length === 0) {
      await sb.from("cron_job_health").update({
        last_success_at: new Date().toISOString(),
        consecutive_failures: 0,
        status: "healthy",
        total_runs: (cronJob?.total_runs || 0) + 1,
      }).eq("job_name", JOB_NAME);
      return okResponse({ processed: 0, debts_updated: debtsUpdated });
    }

    let processed = 0;
    for (const p of payments) {
      const debtor = p.debtors as any;
      const phone = debtor?.phone_primary;
      if (!phone) continue;

      const nome = debtor?.name || 'Senhor(a)';
      const valor = Number(p.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

      await sb.from('asaas_payments').update({ status: 'vencido', atualizado_em: new Date().toISOString() }).eq('id', p.id);

      if (p.reminder_count < 3) {
        try {
          const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
          await fetch(fnUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
            },
            body: JSON.stringify({
              action: 'send', phone, tenant_id: p.tenant_id, case_id: p.caso_id,
              message: `Sr./Sra. ${nome}, seu pagamento de ${valor} venceu. Ainda posso ajudar a resolver. Quer que eu gere um novo link?`,
            }),
          });
          await sb.from('asaas_payments').update({ reminder_count: p.reminder_count + 1 }).eq('id', p.id);
          processed++;
        } catch (e) {
          console.error(`Overdue handler failed for payment ${p.id}:`, e);
        }
      }
    }

    await sb.from("cron_job_health").update({
      last_success_at: new Date().toISOString(),
      consecutive_failures: 0,
      status: "healthy",
      total_runs: (cronJob?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({ processed, debts_updated: debtsUpdated });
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
