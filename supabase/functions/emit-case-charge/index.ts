/**
 * emit-case-charge — Etapa 2.1: emissão real (Asaas PIX) a partir de case_charges em draft.
 * Reutiliza o padrão de credenciais/decrypt de generate-payment sem alterar esse arquivo.
 * Não grava em asaas_payments (contrato da etapa 2.2 / reconciliação webhook).
 *
 * Contrato HTTP: sempre status 200 + JSON. Erros: { ok: false, error, code }.
 * Autenticação: getCallerContext valida JWT do usuário (Authorization Bearer) — use service role só no servidor.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";
import { safeDecrypt, EncryptionKeyNotConfiguredError, DecryptionFailedError } from "../_shared/crypto.ts";
import { getCallerContext } from "../_shared/auth.ts";
import { sendText, sendImage, formatPhone, formatDateBR, formatCurrencyBR, delay } from "../_shared/zapi.ts";

const FN = "emit-case-charge";

/** Resposta de erro com HTTP 200 (evita 401/4xx do gateway/cliente parse). */
function fail(msg: string, code: number) {
  return okResponse({ ok: false, error: msg, code });
}

/** Resposta de sucesso */
function success(payload: Record<string, unknown>) {
  return okResponse({ ok: true, ...payload });
}

async function getAsaasClient(sb: ReturnType<typeof adminClient>, tenantId: string) {
  const { data: config, error } = await sb
    .from("tenant_payment_config")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("ativo", true)
    .single();
  if (error || !config) throw new Error("Gateway de pagamento não configurado para este tenant");

  const apiKey = await safeDecrypt(sb, config.api_key_encrypted, `${FN}:crypto`);
  const baseUrl = (config as { ambiente?: string }).ambiente === "producao"
    ? "https://api.asaas.com/v3"
    : "https://sandbox.asaas.com/api/v3";
  return { apiKey, baseUrl };
}

async function findOrCreateCustomer(
  apiKey: string,
  baseUrl: string,
  sb: ReturnType<typeof adminClient>,
  debtor: {
    id: string;
    name: string;
    document_number: string | null;
    email: string | null;
    phone_primary: string | null;
    address_street: string | null;
    address_zip: string | null;
  },
  tenantId: string,
): Promise<string> {
  const { data: existing } = await sb
    .from("asaas_payments")
    .select("gateway_customer_id")
    .eq("devedor_id", debtor.id)
    .eq("tenant_id", tenantId)
    .not("gateway_customer_id", "is", null)
    .limit(1)
    .maybeSingle();

  if (existing?.gateway_customer_id) return existing.gateway_customer_id;

  const cpf = (debtor.document_number || "").replace(/\D/g, "");
  if (!cpf) throw new Error("Devedor sem CPF/CNPJ cadastrado");

  const phone = (debtor.phone_primary || "").replace(/[+()\s-]/g, "");
  const payload: Record<string, string> = { name: debtor.name || "Devedor", cpfCnpj: cpf };
  if (phone) payload.mobilePhone = phone;
  if (debtor.email) payload.email = debtor.email;
  if (debtor.address_street) payload.address = debtor.address_street;
  if (debtor.address_zip) payload.postalCode = debtor.address_zip.replace(/-/g, "");

  const res = await fetch(`${baseUrl}/customers`, {
    method: "POST",
    headers: { "Content-Type": "application/json", access_token: apiKey },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Asaas customer error: ${JSON.stringify(data)}`);
  return data.id as string;
}

async function createPixPayment(
  apiKey: string,
  baseUrl: string,
  customerId: string,
  value: number,
  dueDateYmd: string,
  description: string,
  externalRef: string,
): Promise<{ id: string; invoiceUrl: string | null }> {
  const res = await fetch(`${baseUrl}/payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json", access_token: apiKey },
    body: JSON.stringify({
      customer: customerId,
      billingType: "PIX",
      value,
      dueDate: dueDateYmd,
      description,
      externalReference: externalRef,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Asaas payment error: ${JSON.stringify(data)}`);
  return { id: data.id as string, invoiceUrl: (data.invoiceUrl as string) ?? null };
}

async function fetchQrAndUpload(
  apiKey: string,
  baseUrl: string,
  paymentId: string,
  sb: ReturnType<typeof adminClient>,
  tenantId: string,
): Promise<{ pixQrCodeUrl: string | null; pixCopiaECola: string | null }> {
  try {
    const qrRes = await fetch(`${baseUrl}/payments/${paymentId}/pixQrCode`, {
      headers: { access_token: apiKey },
    });
    const qrData = await qrRes.json();
    let pixQrCodeUrl: string | null = null;
    if (qrData.encodedImage) {
      const binaryStr = atob(qrData.encodedImage);
      const bytes = new Uint8Array(binaryStr.length);
      for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);
      const filePath = `${tenantId}/${paymentId}.png`;
      await sb.storage.from("qrcodes").upload(filePath, bytes.buffer, {
        contentType: "image/png",
        upsert: true,
      });
      const { data: urlData } = sb.storage.from("qrcodes").getPublicUrl(filePath);
      pixQrCodeUrl = urlData.publicUrl;
    }
    return { pixQrCodeUrl, pixCopiaECola: (qrData.payload as string) ?? null };
  } catch (e) {
    console.error(`${FN}: QR Code fetch failed:`, e);
    return { pixQrCodeUrl: null, pixCopiaECola: null };
  }
}

async function deleteAsaasPaymentBestEffort(baseUrl: string, apiKey: string, paymentId: string) {
  try {
    const res = await fetch(`${baseUrl}/payments/${paymentId}`, {
      method: "DELETE",
      headers: { access_token: apiKey },
    });
    if (!res.ok) {
      const t = await res.text();
      console.warn(`${FN}: Asaas delete payment ${paymentId} não OK: ${res.status} ${t}`);
    }
  } catch (e) {
    console.warn(`${FN}: Asaas delete payment falhou:`, e);
  }
}

serve(guardedHandler(FN, async (req) => {
  try {
    if (req.method !== "POST") {
      return fail("Método não permitido", 405);
    }

    let body: { case_charge_id?: string };
    try {
      body = await req.json();
    } catch {
      return fail("JSON inválido", 400);
    }

    const caseChargeId = body.case_charge_id;
    if (!caseChargeId || typeof caseChargeId !== "string") {
      return fail("case_charge_id obrigatório", 400);
    }

    const sb = adminClient();

    const caller = await getCallerContext(req, sb);
    if (!caller.ok) {
      return fail(caller.error, caller.status);
    }
    const { tenantId } = caller;

    let apiKey: string;
    let baseUrl: string;
    try {
      const client = await getAsaasClient(sb, tenantId);
      apiKey = client.apiKey;
      baseUrl = client.baseUrl;
    } catch (err) {
      if (err instanceof EncryptionKeyNotConfiguredError) {
        return fail("encryption_key_not_configured", 503);
      }
      if (err instanceof DecryptionFailedError) {
        return fail(`credential_decryption_failed: ${err.message}`, 500);
      }
      throw err;
    }

    const { data: charge, error: chargeErr } = await sb
      .from("case_charges")
      .select(`
      *,
      debtors (
        id,
        name,
        document_number,
        email,
        phone_primary,
        address_street,
        address_zip
      )
    `)
      .eq("id", caseChargeId)
      .eq("tenant_id", tenantId)
      .maybeSingle();

    if (chargeErr) return fail(chargeErr.message, 500);
    if (!charge) return fail("Cobrança não encontrada ou sem permissão", 404);

    const row = charge as Record<string, unknown>;
    const status = row.status as string;
    const existingPid = row.provider_charge_id as string | null;

    if (status === "pending" && existingPid) {
      return success({
        success: true,
        idempotent: true,
        case_charge: charge,
      });
    }

    if (status !== "draft") {
      return fail(
        "Somente cobranças em rascunho podem ser emitidas (ou já foram processadas).",
        409,
      );
    }

    const debtor = row.debtors as Record<string, string | null> | null;
    if (!debtor?.id) return fail("Devedor não encontrado para esta cobrança", 400);

    const amount = Number(row.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return fail("Valor da cobrança inválido", 400);
    }

    const dueDate = String(row.due_date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return fail("due_date inválido", 400);
    }

    const descRaw = (row.description as string) || "Cobrança operacional";
    const description = descRaw.length > 200 ? `${descRaw.slice(0, 197)}...` : descRaw;
    const externalRef = `case_charge:${caseChargeId}`;

    const customerId = await findOrCreateCustomer(apiKey, baseUrl, sb, {
      id: debtor.id,
      name: debtor.name || "Devedor",
      document_number: debtor.document_number ?? null,
      email: debtor.email ?? null,
      phone_primary: debtor.phone_primary ?? null,
      address_street: debtor.address_street ?? null,
      address_zip: debtor.address_zip ?? null,
    }, tenantId);

    const pay = await createPixPayment(
      apiKey,
      baseUrl,
      customerId,
      amount,
      dueDate,
      description,
      externalRef,
    );

    const { pixQrCodeUrl, pixCopiaECola } = await fetchQrAndUpload(
      apiKey,
      baseUrl,
      pay.id,
      sb,
      tenantId,
    );

    const meta = { ...(row.metadata as Record<string, unknown> || {}) };
    meta.asaas_external_reference = externalRef;
    meta.emit_issued_at = new Date().toISOString();

    const { data: updated, error: upErr } = await sb
      .from("case_charges")
      .update({
        status: "pending",
        provider: "asaas",
        provider_charge_id: pay.id,
        invoice_url: pay.invoiceUrl,
        pix_payload: pixCopiaECola,
        pix_qr_code: pixQrCodeUrl,
        metadata: meta,
      })
      .eq("id", caseChargeId)
      .eq("tenant_id", tenantId)
      .eq("status", "draft")
      .select()
      .maybeSingle();

    if (upErr) return fail(upErr.message, 500);

    if (!updated) {
      await deleteAsaasPaymentBestEffort(baseUrl, apiKey, pay.id);
      const { data: current } = await sb
        .from("case_charges")
        .select("*")
        .eq("id", caseChargeId)
        .eq("tenant_id", tenantId)
        .maybeSingle();
      if (current && (current as { status: string }).status === "pending" &&
        (current as { provider_charge_id: string | null }).provider_charge_id)
      {
        return success({ success: true, idempotent: true, case_charge: current });
      }
      return fail(
        "Emissão duplicada evitada: estado da cobrança mudou durante o processamento.",
        409,
      );
    }

    // ── Best-effort: enviar link PIX via WhatsApp ──
    try {
      const phone = debtor.phone_primary;
      if (phone) {
        const fmtPhone = formatPhone(phone);
        const nome = debtor.name || "Senhor(a)";
        const valor = formatCurrencyBR(amount);
        const venc = formatDateBR(dueDate);
        const link = pay.invoiceUrl || pixCopiaECola || "";

        await sendText(
          fmtPhone,
          `Olá ${nome}! Segue o link para pagamento da sua dívida no valor de ${valor}:\n${link}\nVencimento: ${venc}. Qualquer dúvida é só responder aqui.`,
        );
        await delay(1000);

        if (pixQrCodeUrl) {
          await sendImage(fmtPhone, pixQrCodeUrl, "QR Code PIX");
          await delay(1000);
        }

        if (pixCopiaECola) {
          await sendText(fmtPhone, `Código PIX copia e cola:\n${pixCopiaECola}`);
        }

        // Registrar em case_interactions
        const caseId = (row.case_id as string) || "";
        await sb.from("case_interactions").insert({
          tenant_id: tenantId,
          case_id: caseId,
          channel: "whatsapp",
          emitter_type: "system",
          emitter_name: "emit-case-charge",
          content: `Link PIX enviado: ${valor} venc. ${venc}`,
          content_type: "text",
          delivery_status: "sent",
          metadata: { case_charge_id: caseChargeId, provider_charge_id: pay.id },
        });

        // Registrar em integration_logs
        await sb.from("integration_logs").insert({
          tenant_id: tenantId,
          integration_type: "zapi",
          adapter_used: "send-text",
          is_mock: false,
          method_called: "send-text",
          status: "success",
          case_id: caseId,
          debtor_id: debtor.id,
          reference_entity_type: "case_charge",
          reference_entity_id: caseChargeId,
          edge_function_name: FN,
          triggered_by_type: "system",
          occurred_at: new Date().toISOString(),
        });
      }
    } catch (whatsappErr) {
      console.error(`${FN}: WhatsApp send failed (best-effort):`, whatsappErr);
      // Registrar falha em integration_logs
      try {
        const caseId = (row.case_id as string) || "";
        await sb.from("integration_logs").insert({
          tenant_id: tenantId,
          integration_type: "zapi",
          adapter_used: "send-text",
          is_mock: false,
          method_called: "send-text",
          status: "error",
          error_message: whatsappErr instanceof Error ? whatsappErr.message : String(whatsappErr),
          case_id: caseId,
          debtor_id: debtor.id,
          reference_entity_type: "case_charge",
          reference_entity_id: caseChargeId,
          edge_function_name: FN,
          triggered_by_type: "system",
          occurred_at: new Date().toISOString(),
        });
      } catch (_) { /* best effort */ }
    }

    return success({ success: true, idempotent: false, case_charge: updated });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return fail(msg, 500);
  }
}));
