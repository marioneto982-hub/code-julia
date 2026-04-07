import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { formatCurrencyBR } from "../_shared/zapi.ts";

/** Comparação em tempo constante (UTF-8); exige mesmo comprimento em caracteres antes de codificar. */
function timingSafeEqualAscii(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  if (ba.length !== bb.length) return false;
  return crypto.subtle.timingSafeEqual(ba, bb);
}

serve(guardedHandler("payment-webhook", async (req) => {
  // ── 1. Header Asaas: nome fixo, valor exato (trim), obrigatório antes de body/DB mutável ──
  const incomingToken = (req.headers.get("asaas-access-token") ?? "").trim();
  if (!incomingToken) {
    console.error("payment-webhook: missing or empty asaas-access-token");
    return errorResponse("auth_missing", 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return errorResponse("invalid_json", 400);
  }

  const b = body as Record<string, any>;
  const event = b.event;
  const paymentData = b.payment;

  if (!event || !paymentData?.id) {
    return okResponse({ received: true });
  }

  const sb = adminClient();

  // ── 2. Resolver pagamento (necessário para escolher secret por tenant) ──
  const { data: payment } = await sb.from("asaas_payments")
    .select("*, debtors:devedor_id(id, name, phone_primary, document_number)")
    .eq("gateway_payment_id", paymentData.id)
    .maybeSingle();

  if (!payment) {
    return okResponse({ received: true, warning: "payment_not_found" });
  }

  // ── 3. Secret esperado: tenant_payment_config.webhook_secret (trim) ou fallback ASAAS_WEBHOOK_SECRET (trim) ──
  const { data: config } = await sb.from("tenant_payment_config")
    .select("webhook_secret")
    .eq("tenant_id", payment.tenant_id)
    .eq("ativo", true)
    .maybeSingle();

  const tenantSecret = (config?.webhook_secret ?? "").trim();
  const globalSecret = (Deno.env.get("ASAAS_WEBHOOK_SECRET") ?? "").trim();
  const expectedSecret = tenantSecret || globalSecret;

  if (!expectedSecret) {
    console.error(`payment-webhook: webhook secret not configured for tenant ${payment.tenant_id}`);
    return errorResponse("webhook_secret_not_configured", 503);
  }

  if (!timingSafeEqualAscii(incomingToken, expectedSecret)) {
    console.error(`payment-webhook: token mismatch for tenant ${payment.tenant_id}`);
    return errorResponse("auth_failed", 401);
  }

  // ── 4. Idempotência — somente após auth (evita poluir tabela sem token válido) ──
  const idempKey = `asaas-webhook-${paymentData.id}-${event}`;
  const { error: idempErr } = await sb.from("idempotency_keys").insert({
    idempotency_key: idempKey,
    operation_type: "payment-webhook",
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  });

  if (idempErr?.code === "23505") {
    return okResponse({ received: true, ignored: "duplicate" });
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

    const postPayload: Record<string, unknown> = {};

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
          postPayload.send_payment_link = { payment_id: nextPayment.id, tenant_id: payment.tenant_id };
        }
      }

      if (phone) {
        postPayload.acordo_confirm = {
          phone,
          tenant_id: payment.tenant_id,
          caso_id: payment.caso_id,
          nome,
        };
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
          postPayload.case_charge_notify = {
            charge_id: charge.id,
            case_id: charge.case_id,
            tenant_id: payment.tenant_id,
            phone: chargePhone,
            nome: chargeNome,
            amount_label: chargeValor,
          };
        }

        if (charge.installment_group_id) {
          const { data: groupCharges } = await sb
            .from("case_charges")
            .select("id, status")
            .eq("installment_group_id", charge.installment_group_id)
            .eq("tenant_id", payment.tenant_id);

          const allPaidGroup = groupCharges?.every(
            (g: { id: string; status: string }) => g.id === charge.id || g.status === "paid",
          );
          if (allPaidGroup) {
            await sb.from("collection_cases").update({
              stage: "encerrado_com_recuperacao",
            }).eq("id", charge.case_id).eq("tenant_id", payment.tenant_id);
          }
        }
      }
    } catch (caseChargeErr) {
      console.error("payment-webhook: case_charge processing failed:", caseChargeErr);
    }

    if (Object.keys(postPayload).length > 0) {
      const { error: jobErr } = await sb.from("asaas_webhook_post_jobs").insert({
        tenant_id: payment.tenant_id,
        asaas_payment_id: payment.id,
        gateway_payment_id: String(paymentData.id),
        webhook_event: event,
        payload: postPayload,
        status: "pending",
        next_retry_at: new Date().toISOString(),
      });
      if (jobErr) {
        if (jobErr.code === "23505") {
          console.log(JSON.stringify({ origin: "payment-webhook", note: "post_job_already_exists", payment_id: payment.id, event }));
        } else {
          console.error(JSON.stringify({ origin: "payment-webhook", error: jobErr.message, code: jobErr.code }));
        }
      }
    }

  } else if (event === "PAYMENT_OVERDUE") {
    await sb.from("asaas_payments").update({ status: "vencido", atualizado_em: new Date().toISOString() }).eq("id", payment.id);

    if (payment.reminder_count < 3 && phone) {
      const valor = Number(payment.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
      const overduePayload = {
        overdue_message: {
          phone,
          tenant_id: payment.tenant_id,
          caso_id: payment.caso_id,
          nome,
          valor_text: valor,
        },
      };
      const { error: jobErr } = await sb.from("asaas_webhook_post_jobs").insert({
        tenant_id: payment.tenant_id,
        asaas_payment_id: payment.id,
        gateway_payment_id: String(paymentData.id),
        webhook_event: event,
        payload: overduePayload,
        status: "pending",
        next_retry_at: new Date().toISOString(),
      });
      if (jobErr && jobErr.code !== "23505") {
        console.error(JSON.stringify({ origin: "payment-webhook", error: jobErr.message, code: jobErr.code, event: "OVERDUE_JOB" }));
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
