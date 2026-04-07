import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { safeDecrypt, EncryptionKeyNotConfiguredError, DecryptionFailedError } from "../_shared/crypto.ts";
import { resolveEdgeTenantId, isTenantResolutionFailure, assertTenantOwnership } from "../_shared/auth.ts";

function formatarDataBrasil(date: Date = new Date()): string {
  return date.toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).split('/').reverse().join('-');
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

async function getAsaasClient(sb: any, tenant_id: string) {
  const { data: config, error } = await sb
    .from('tenant_payment_config')
    .select('*')
    .eq('tenant_id', tenant_id)
    .eq('ativo', true)
    .single();
  if (error || !config) throw new Error('Gateway de pagamento não configurado para este tenant');

  // Fail-closed: safeDecrypt throws typed errors
  const apiKey = await safeDecrypt(sb, config.api_key_encrypted, 'generate-payment:crypto');

  const baseUrl = config.ambiente === 'producao'
    ? 'https://api.asaas.com/v3'
    : 'https://sandbox.asaas.com/api/v3';
  return { apiKey, baseUrl };
}

serve(guardedHandler("generate-payment", async (req) => {
  const body = await req.json();
  const { caso_id, acordo_id, tipo_acordo, valor_total, valor_entrada, numero_parcelas, valor_parcela, data_entrada } = body;

  if (!caso_id) return errorResponse("caso_id obrigatório");

  const sb = adminClient();

  // ── Security: JWT para chamada externa; service_role/internal-secret para chamada interna ──
  const resolution = await resolveEdgeTenantId(req, sb, body.tenant_id);
  if (isTenantResolutionFailure(resolution)) return errorResponse(resolution.error, resolution.status);
  const { tenantId } = resolution;

  // Fail-closed: crypto errors return specific HTTP codes
  let apiKey: string;
  let baseUrl: string;
  try {
    const client = await getAsaasClient(sb, tenantId);
    apiKey = client.apiKey;
    baseUrl = client.baseUrl;
  } catch (err) {
    if (err instanceof EncryptionKeyNotConfiguredError) {
      return errorResponse("encryption_key_not_configured", 503);
    }
    if (err instanceof DecryptionFailedError) {
      return errorResponse("credential_decryption_failed", 500);
    }
    throw err;
  }

  // Get case + debtor — enforce tenant ownership via query filter
  const { data: caso } = await sb.from('collection_cases')
    .select('*, debtors!inner(id, name, document_number, email, phone_primary, address_street, address_city, address_state, address_zip)')
    .eq('id', caso_id)
    .eq('tenant_id', tenantId)
    .single();
  if (!caso) return errorResponse("Caso não encontrado ou sem permissão", 404);
  const debtor = caso.debtors;

  // If acordo_id provided, verify it belongs to this tenant
  if (acordo_id) {
    const { data: acordo } = await sb.from('signed_agreements')
      .select('id, tenant_id')
      .eq('id', acordo_id)
      .single();
    if (!acordo) return errorResponse("Acordo não encontrado", 404);
    const ownershipErr = assertTenantOwnership(acordo.tenant_id, tenantId, "acordo");
    if (ownershipErr) return errorResponse(ownershipErr.error, ownershipErr.status);
  }

  // Create or find customer in Asaas
  // Check if we already have a gateway_customer_id in asaas_payments for this debtor+tenant
  let customerId: string | null = null;
  const { data: existingPayment } = await sb.from('asaas_payments')
    .select('gateway_customer_id')
    .eq('devedor_id', debtor.id)
    .eq('tenant_id', tenantId)
    .not('gateway_customer_id', 'is', null)
    .limit(1)
    .maybeSingle();

  if (existingPayment?.gateway_customer_id) {
    customerId = existingPayment.gateway_customer_id;
  }

  if (!customerId) {
    const cpf = (debtor.document_number || '').replace(/[./-]/g, '');
    const phone = (debtor.phone_primary || '').replace(/[+()\s-]/g, '');

    if (!cpf) return errorResponse("Devedor sem CPF/CNPJ cadastrado", 400);

    const customerPayload: Record<string, any> = {
      name: debtor.name,
      cpfCnpj: cpf,
    };
    if (phone) customerPayload.mobilePhone = phone;
    if (debtor.email) customerPayload.email = debtor.email;
    if (debtor.address_street) customerPayload.address = debtor.address_street;
    if (debtor.address_zip) customerPayload.postalCode = debtor.address_zip.replace(/-/g, '');

    const custRes = await fetch(`${baseUrl}/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'access_token': apiKey },
      body: JSON.stringify(customerPayload),
    });
    const custData = await custRes.json();
    if (!custRes.ok) throw new Error(`Asaas customer error: ${JSON.stringify(custData)}`);
    customerId = custData.id;
  }

  const paymentIds: string[] = [];
  const debtorName = debtor.name || 'Devedor';
  const entradaDate = data_entrada ? new Date(data_entrada) : new Date(Date.now() + 86400000);

  async function createPayment(value: number, dueDate: Date, description: string, externalRef: string, parcNum: number, totalParc: number) {
    const payRes = await fetch(`${baseUrl}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'access_token': apiKey },
      body: JSON.stringify({
        customer: customerId,
        billingType: 'PIX',
        value,
        dueDate: formatarDataBrasil(dueDate),
        description,
        externalReference: externalRef,
      }),
    });
    const payData = await payRes.json();
    if (!payRes.ok) throw new Error(`Asaas payment error: ${JSON.stringify(payData)}`);

    // Get QR Code
    let pixQrCodeUrl = null;
    let pixCopiaECola = null;
    try {
      const qrRes = await fetch(`${baseUrl}/payments/${payData.id}/pixQrCode`, {
        headers: { 'access_token': apiKey },
      });
      const qrData = await qrRes.json();
      if (qrData.encodedImage) {
        const binaryStr = atob(qrData.encodedImage);
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) bytes[i] = binaryStr.charCodeAt(i);

        const filePath = `${tenantId}/${payData.id}.png`;
        await sb.storage.from('qrcodes').upload(filePath, bytes.buffer, {
          contentType: 'image/png', upsert: true,
        });
        const { data: urlData } = sb.storage.from('qrcodes').getPublicUrl(filePath);
        pixQrCodeUrl = urlData.publicUrl;
      }
      pixCopiaECola = qrData.payload || null;
    } catch (e) {
      console.error('QR Code fetch failed:', e);
    }

    // Save to DB — use tenantId from JWT, not from request body
    const { data: inserted } = await sb.from('asaas_payments').insert({
      tenant_id: tenantId,
      caso_id,
      acordo_id: acordo_id || null,
      devedor_id: debtor.id,
      gateway: 'asaas',
      gateway_payment_id: payData.id,
      gateway_customer_id: customerId,
      valor: value,
      vencimento: formatarDataBrasil(dueDate),
      tipo: totalParc === 1 ? 'avista' : (parcNum === 1 ? 'parcela_entrada' : `parcela_${parcNum}`),
      numero_parcela: parcNum,
      total_parcelas: totalParc,
      status: 'pendente',
      pix_qr_code_url: pixQrCodeUrl,
      pix_copia_cola: pixCopiaECola,
      link_pagamento: payData.invoiceUrl || null,
    }).select('id').single();

    if (inserted) paymentIds.push(inserted.id);
    return inserted;
  }

  if (tipo_acordo === 'avista' || (!numero_parcelas || numero_parcelas <= 1)) {
    await createPayment(valor_total || valor_entrada, entradaDate, `Acordo - ${debtorName} - Ref: ${acordo_id}`, acordo_id || caso_id, 1, 1);
  } else {
    for (let i = 1; i <= numero_parcelas; i++) {
      const val = i === 1 ? (valor_entrada || valor_parcela) : valor_parcela;
      const dueDate = i === 1 ? entradaDate : addMonths(entradaDate, i - 1);
      const desc = `Parcela ${i}/${numero_parcelas} - ${debtorName} - Ref: ${acordo_id}`;
      const extRef = `${acordo_id}-parcela-${i}`;
      await createPayment(val, dueDate, desc, extRef, i, numero_parcelas);
    }
  }

  return okResponse({ success: true, payment_ids: paymentIds });
}));
