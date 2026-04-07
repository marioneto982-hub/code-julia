import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

function ehDiaUtil(): boolean {
  const now = new Date();
  const brDate = new Date(now.toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const day = brDate.getDay();
  return day !== 0 && day !== 6;
}

serve(guardedHandler("cancel-agreement", async () => {
  if (!ehDiaUtil()) return okResponse({ skipped: true, reason: 'not_business_day' });

  const sb = adminClient();
  const now = new Date();

  const { data: agreements } = await sb.from('signed_agreements')
    .select('*, debtors:devedor_id(name, phone_primary)')
    .eq('status', 'enviado_assinatura')
    .lt('reminder_count', 2);

  if (!agreements || agreements.length === 0) return okResponse({ processed: 0 });

  let reminders = 0, cancelled = 0;

  for (const a of agreements) {
    const enviado = new Date(a.enviado_em || a.criado_em);
    const daysSince = Math.floor((now.getTime() - enviado.getTime()) / 86400000);
    const debtor = a.debtors as any;
    const nome = debtor?.name || 'Senhor(a)';
    const phone = debtor?.phone_primary;

    if (daysSince > 10) {
      // Cancel
      await sb.from('signed_agreements').update({
        status: 'cancelado', cancelado_em: now.toISOString(), atualizado_em: now.toISOString(),
      }).eq('id', a.id);

      if (phone) {
        const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
        try {
          await fetch(fnUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
            body: JSON.stringify({
              action: 'send', phone, tenant_id: a.tenant_id,
              message: `Sr./Sra. ${nome}, como o contrato não foi assinado, precisamos reiniciar o processo. Podemos conversar sobre novas condições?`,
            }),
          });
        } catch (err) {
          console.error("[cancel-agreement] Failed to send notification:", err);
        }
      }
      cancelled++;
    } else if (daysSince >= 3) {
      // Send reminder
      const signerLink = a.zapsign_link_devedor ? `https://app.zapsign.com.br/verificar/${a.zapsign_link_devedor}` : '';
      if (phone && signerLink) {
        const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
        try {
          await fetch(fnUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
            body: JSON.stringify({
              action: 'send', phone, tenant_id: a.tenant_id,
              message: `Sr./Sra. ${nome}, seu contrato ainda aguarda assinatura. Para acessá-lo: ${signerLink}`,
            }),
          });
        } catch (err) {
          console.error("[cancel-agreement] Failed to send notification:", err);
        }
      }
      await sb.from('signed_agreements').update({ reminder_count: (a.reminder_count || 0) + 1 }).eq('id', a.id);
      reminders++;
    }
  }

  return okResponse({ reminders, cancelled });
}));
