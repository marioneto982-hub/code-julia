import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { sendText, formatPhone, formatCurrencyBR } from "../_shared/zapi.ts";

serve(guardedHandler("payment-webhook", async (req) => {
  const sb = adminClient();

  // ── 1. WEBHOOK AUTH — MANDATORY ──
  const incomingToken = req.headers.get("asaas-access-token");
  if (!incomingToken) {
    console.error("payment-webhook: missing asaas-access-token header");
    return okResponse({ received: true, error: "auth_missing" });
  }

  const body = await req.json();
  const event = body.event;
  const paymentData = body.payment;

  if (!event || !paymentData?.id) {
    return okResponse({ received: true });
  }

  // ── 2. IDEMPOTENCY ──
  const idempKey = `asaas-webhook-${paymentData.id}-${event}`;
  const { error: idempErr } = await sb.from("idempotency_keys").insert({
    idempotency_key: idempKey,
    operation_type: "payment-webhook",
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  });

  if (idempErr?.code === "23505") {
    return okResponse({ received: true, ignored: "duplicate" });
  }

  // ── 3. FIND PAYMENT ──
  const { data: payment } = await sb.from("asaas_payments")
    .select("*, debtors:devedor_id(id, name, phone_primary, document_number)")
    .eq("gateway_payment_id", paymentData.id)
    .maybeSingle();

  if (!payment) {
    return okResponse({ received: true, warning: "payment_not_found" });
  }

  // ── 4. VALIDATE TOKEN — tenant-specific then global ──
  let authenticated = false;
  const { data: config } = await sb.from("tenant_payment_config")
    .select("webhook_secret")
    .eq("tenant_id", payment.tenant_id)
    .eq("ativo", true)
    .maybeSingle();

  const globalSecret = Deno.env.get("ASAAS_WEBHOOK_SECRET");
  if (config?.webhook_secret) {
    authenticated = config.webhook_secret === incomingToken;
  } else if (globalSecret) {
    authenticated = globalSecret === incomingToken;
  }

  if (!authenticated) {
    console.error(`payment-webhook: token mismatch for tenant ${payment.tenant_id}`);
    return okResponse({ received: true, error: "auth_failed" });
  }

  // ── 5. PROCESS EVENT ──
  const debtor = payment.debtors as any;
  const nome = debtor?.name || "Senhor(a)";
  const phone = debtor?.phone_primary || "";

  if (event === "PAYMENT_RECEIVED" || event === "PAYMENT_CONFIRMED") {
    const now = new Date().toISOString();
    await sb.from("asaas_payments").update({
      status: "pago", pago_em: now, atualizado_em: now,
    }).eq("id", payment.id);

    if (payment.acordo_id) {
      const { data: allPayments } = await sb.from("asaas_payments")
        .select("id, status")
        .eq("acordo_id", payment.acordo_id);

      const allPaid = allPayments?.every(p => p.id === payment.id || p.status === "pago");
      if (allPaid) {
        await sb.from("collection_cases").update({ stage: "encerrado_com_recuperacao" }).eq("id", payment.caso_id);
      } else {
        const nextPayment = allPayments?.find(p => p.id !== payment.id && p.status === "pendente");
        if (nextPayment) {
          try {
            const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-payment-link`;
            await fetch(fnUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
              body: JSON.stringify({ payment_id: nextPayment.id, tenant_id: payment.tenant_id }),
            });
          } catch (e) {
            console.error("send-payment-link call failed:", e);
          }
        }
      }

      if (phone) {
        try {
          const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
          await fetch(fnUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
            body: JSON.stringify({
              action: "send", phone, tenant_id: payment.tenant_id, case_id: payment.caso_id,
              message: `Sr./Sra. ${nome}, pagamento confirmado! ✅ Obrigada pela confiança.`,
            }),
          });
        } catch (e) {
          console.error("WhatsApp notification failed:", e);
        }
      }
    }

    await sb.from("audit_logs").insert({
      tenant_id: payment.tenant_id,
      entity_type: "payment",
      entity_id: payment.id,
      action: "payment.confirmed",
      action_description: `Pagamento ${paymentData.id} confirmado via webhook Asaas`,
      actor_type: "system",
      source: "asaas_webhook",
      criticality: "medium",
    });

    // ── case_charges: atualizar status e enviar confirmação ──
    try {
      const { data: charge } = await sb
        .from("case_charges")
        .select("*, debtors:debtor_id(id, name, phone_primary)")
        .eq("provider_charge_id", paymentData.id)
        .eq("tenant_id", payment.tenant_id)
        .maybeSingle();

      if (charge) {
        const paidNow = new Date().toISOString();
        await sb.from("case_charges").update({
          status: "paid",
          paid_at: paidNow,
        }).eq("id", charge.id).eq("tenant_id", payment.tenant_id);

        const chargeDebtor = (charge as any).debtors;
        const chargePhone = chargeDebtor?.phone_primary;
        const chargeNome = chargeDebtor?.name || "Senhor(a)";
        const chargeValor = formatCurrencyBR(Number(charge.amount));

        if (chargePhone) {
          try {
            await sendText(
              formatPhone(chargePhone),
              `✅ Pagamento de ${chargeValor} confirmado! Obrigado, ${chargeNome}.`,
            );

            await sb.from("case_interactions").insert({
              tenant_id: payment.tenant_id,
              case_id: charge.case_id,
              channel: "whatsapp",
              emitter_type: "system",
              emitter_name: "payment-webhook",
              content: `Confirmação de pagamento: ${chargeValor}`,
              content_type: "text",
              delivery_status: "sent",
              metadata: { case_charge_id: charge.id, event: "PAYMENT_RECEIVED" },
            });
          } catch (whatsappErr) {
            console.error("payment-webhook: case_charge WhatsApp confirmation failed:", whatsappErr);
          }
        }

        // Verificar se todas as parcelas do grupo foram pagas
        if (charge.installment_group_id) {
          const { data: groupCharges } = await sb
            .from("case_charges")
            .select("id, status")
            .eq("installment_group_id", charge.installment_group_id)
            .eq("tenant_id", payment.tenant_id);

          const allPaid = groupCharges?.every(
            (g: { id: string; status: string }) => g.id === charge.id || g.status === "paid",
          );
          if (allPaid) {
            await sb.from("collection_cases").update({
              stage: "encerrado_com_recuperacao",
            }).eq("id", charge.case_id).eq("tenant_id", payment.tenant_id);
          }
        }
      }
    } catch (caseChargeErr) {
      console.error("payment-webhook: case_charge processing failed:", caseChargeErr);
    }

  } else if (event === "PAYMENT_OVERDUE") {
    await sb.from("asaas_payments").update({ status: "vencido", atualizado_em: new Date().toISOString() }).eq("id", payment.id);

    if (payment.reminder_count < 3 && phone) {
      const valor = Number(payment.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
      try {
        const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
        await fetch(fnUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
          body: JSON.stringify({
            action: "send", phone, tenant_id: payment.tenant_id, case_id: payment.caso_id,
            message: `Sr./Sra. ${nome}, notei que o pagamento de ${valor} venceu. Ainda consigo te ajudar a regularizar. Posso gerar um novo link?`,
          }),
        });
      } catch (e) {
        console.error("Overdue WhatsApp notification failed:", e);
      }
      await sb.from("asaas_payments").update({ reminder_count: payment.reminder_count + 1 }).eq("id", payment.id);
    }

    await sb.from("audit_logs").insert({
      tenant_id: payment.tenant_id,
      entity_type: "payment",
      entity_id: payment.id,
      action: "payment.overdue",
      action_description: `Pagamento ${paymentData.id} vencido`,
      actor_type: "system",
      source: "asaas_webhook",
      criticality: "medium",
    });

  } else if (event === "PAYMENT_DELETED") {
    await sb.from("asaas_payments").update({ status: "cancelado", atualizado_em: new Date().toISOString() }).eq("id", payment.id);

    await sb.from("audit_logs").insert({
      tenant_id: payment.tenant_id,
      entity_type: "payment",
      entity_id: payment.id,
      action: "payment.deleted",
      action_description: `Pagamento ${paymentData.id} cancelado/excluído via Asaas`,
      actor_type: "system",
      source: "asaas_webhook",
      criticality: "low",
    });
  }

  return okResponse({ received: true });
}));
