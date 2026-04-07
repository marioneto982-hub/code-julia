import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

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

serve(guardedHandler("overdue-handler", async () => {
  if (!ehDiaUtil()) return okResponse({ skipped: true, reason: 'not_business_day' });

  const sb = adminClient();
  const today = getTodayBR();

  const { data: payments } = await sb.from('asaas_payments')
    .select('*, debtors:devedor_id(name, phone_primary)')
    .in('status', ['pendente', 'vencido'])
    .lt('vencimento', today)
    .lt('reminder_count', 3);

  if (!payments || payments.length === 0) return okResponse({ processed: 0 });

  let processed = 0;
  for (const p of payments) {
    const debtor = p.debtors as any;
    const phone = debtor?.phone_primary;
    if (!phone) continue;

    const nome = debtor?.name || 'Senhor(a)';
    const valor = Number(p.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    // Update to overdue
    await sb.from('asaas_payments').update({ status: 'vencido', atualizado_em: new Date().toISOString() }).eq('id', p.id);

    if (p.reminder_count < 3) {
      try {
        const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
        await fetch(fnUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
          body: JSON.stringify({
            action: 'send', phone, tenant_id: p.tenant_id, case_id: p.caso_id,
            message: `Sr./Sra. ${nome}, seu pagamento de ${valor} venceu. Ainda posso ajudar a resolver. Quer que eu gere um novo link?`,
          }),
        });
        await sb.from('asaas_payments').update({ reminder_count: p.reminder_count + 1 }).eq('id', p.id);
        processed++;
      } catch (e) {
        console.error(`Overdue handler failed for ${p.id}:`, e);
      }
    }
  }

  return okResponse({ processed });
}));
