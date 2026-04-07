import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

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
  if (!ehDiaUtil()) return okResponse({ skipped: true, reason: 'not_business_day' });

  const sb = adminClient();
  const tomorrow = getTomorrowBR();

  const { data: payments } = await sb.from('asaas_payments')
    .select('*, debtors:devedor_id(name, phone_primary)')
    .eq('status', 'pendente')
    .eq('vencimento', tomorrow)
    .lt('reminder_count', 3);

  if (!payments || payments.length === 0) return okResponse({ sent: 0 });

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

  return okResponse({ sent });
}));
