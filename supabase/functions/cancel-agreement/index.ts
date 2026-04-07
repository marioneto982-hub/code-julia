import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";
import { safeDecrypt } from "../_shared/crypto.ts";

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

  // Buscar todos os tenants que têm acordos pendentes de assinatura
  const { data: agreements } = await sb.from('signed_agreements')
    .select('*, debtors:devedor_id(name, phone_primary)')
    .eq('status', 'enviado_assinatura')
    .lt('reminder_count', 2);

  if (!agreements || agreements.length === 0) return okResponse({ processed: 0 });

  let reminders = 0, cancelled = 0;

  // Agrupar por tenant_id para buscar config ZapSign uma vez por tenant
  const tenantIds = [...new Set(agreements.map(a => a.tenant_id))];
  const zsConfigMap = new Map<string, { token_encrypted: string }>();
  for (const tid of tenantIds) {
    const { data: zsConfig } = await sb.from('tenant_zapsign_config' as any)
      .select('token_encrypted')
      .eq('tenant_id', tid)
      .eq('ativo', true)
      .maybeSingle();
    if (zsConfig) zsConfigMap.set(tid, zsConfig as any);
  }

  for (const a of agreements) {
    const enviado = new Date(a.enviado_em || a.criado_em);
    const daysSince = Math.floor((now.getTime() - enviado.getTime()) / 86400000);
    const debtor = a.debtors as any;
    const nome = debtor?.name || 'Senhor(a)';
    const phone = debtor?.phone_primary;

    if (daysSince > 10) {
      // ── Revogar no ZapSign antes de cancelar no banco ──
      if (a.zapsign_doc_token) {
        const zsConfig = zsConfigMap.get(a.tenant_id);
        if (zsConfig?.token_encrypted) {
          try {
            const token = await safeDecrypt(sb, zsConfig.token_encrypted, "cancel-agreement:crypto");
            const revokeRes = await fetch(
              `https://api.zapsign.com.br/api/v1/docs/${a.zapsign_doc_token}/`,
              { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
            );
            console.log(`[cancel-agreement] ZapSign revoke ${a.zapsign_doc_token}: ${revokeRes.status}`);
          } catch (err) {
            console.error(`[cancel-agreement] ZapSign revocation failed for ${a.id}:`, err);
            // Não impede o cancelamento local — logar e continuar
          }
        }
      }

      // ── Cancelar no banco (com filtro tenant_id) ──
      await sb.from('signed_agreements').update({
        status: 'cancelado', cancelado_em: now.toISOString(), atualizado_em: now.toISOString(),
      }).eq('id', a.id).eq('tenant_id', a.tenant_id);

      if (phone) {
        const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
        try {
          await fetch(fnUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
              'X-Internal-Secret': Deno.env.get("INTERNAL_EDGE_SECRET") ?? '',
            },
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
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
              'X-Internal-Secret': Deno.env.get("INTERNAL_EDGE_SECRET") ?? '',
            },
            body: JSON.stringify({
              action: 'send', phone, tenant_id: a.tenant_id,
              message: `Sr./Sra. ${nome}, seu contrato ainda aguarda assinatura. Para acessá-lo: ${signerLink}`,
            }),
          });
        } catch (err) {
          console.error("[cancel-agreement] Failed to send notification:", err);
        }
      }
      await sb.from('signed_agreements').update({
        reminder_count: (a.reminder_count || 0) + 1,
      }).eq('id', a.id).eq('tenant_id', a.tenant_id);
      reminders++;
    }
  }

  return okResponse({ reminders, cancelled });
}));
