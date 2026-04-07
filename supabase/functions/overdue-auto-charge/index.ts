/**
 * overdue-auto-charge
 *
 * Cron job (daily, Mon–Fri 09:00 BRT) that automatically generates PIX
 * payments for every collection case that:
 *   1. Has total_debt > 0
 *   2. Is NOT closed / paid
 *   3. Was created (or last contacted) at least `dias_atraso_min` days ago
 *   4. Has NO existing asaas_payment with status 'pendente' or 'aguardando'
 *
 * Runs per-tenant for every tenant whose tenant_auto_charge_config.ativo = true.
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";
import { safeDecrypt, EncryptionKeyNotConfiguredError, DecryptionFailedError } from "../_shared/crypto.ts";

const JOB_NAME = "overdue-auto-charge";

// ─── Asaas helpers (mirrors generate-payment logic) ──────────────────────────

async function getAsaasClient(sb: ReturnType<typeof adminClient>, tenantId: string) {
  const { data: config, error } = await sb
    .from("tenant_payment_config")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("ativo", true)
    .single();
  if (error || !config) throw new Error("Gateway não configurado");

  const apiKey = await safeDecrypt(sb, config.api_key_encrypted, `${JOB_NAME}:crypto`);
  const baseUrl = (config as any).ambiente === "producao"
    ? "https://api.asaas.com/v3"
    : "https://sandbox.asaas.com/api/v3";
  return { apiKey, baseUrl };
}

async function findOrCreateCustomer(
  apiKey: string,
  baseUrl: string,
  sb: ReturnType<typeof adminClient>,
  debtor: any,
  tenantId: string,
): Promise<string> {
  // Check if we already have a customer id stored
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
  if (!cpf) throw new Error(`Devedor ${debtor.id} sem CPF/CNPJ`);

  const phone = (debtor.phone_primary || "").replace(/[+()\s-]/g, "");
  const payload: Record<string, string> = { name: debtor.name, cpfCnpj: cpf };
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
  if (!res.ok) throw new Error(`Asaas customer: ${JSON.stringify(data)}`);
  return data.id as string;
}

function formatDateBR(d: Date): string {
  return d.toLocaleDateString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).split("/").reverse().join("-");
}

async function createPixPayment(
  apiKey: string,
  baseUrl: string,
  customerId: string,
  value: number,
  dueDate: Date,
  description: string,
  externalRef: string,
): Promise<{ id: string; invoiceUrl?: string }> {
  const res = await fetch(`${baseUrl}/payments`, {
    method: "POST",
    headers: { "Content-Type": "application/json", access_token: apiKey },
    body: JSON.stringify({
      customer: customerId,
      billingType: "PIX",
      value,
      dueDate: formatDateBR(dueDate),
      description,
      externalReference: externalRef,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Asaas payment: ${JSON.stringify(data)}`);
  return { id: data.id, invoiceUrl: data.invoiceUrl };
}

async function fetchQrCode(
  apiKey: string,
  baseUrl: string,
  paymentId: string,
  sb: ReturnType<typeof adminClient>,
  tenantId: string,
): Promise<{ pixQrCodeUrl: string | null; pixCopiaECola: string | null }> {
  try {
    const res = await fetch(`${baseUrl}/payments/${paymentId}/pixQrCode`, {
      headers: { access_token: apiKey },
    });
    const qr = await res.json();
    let pixQrCodeUrl: string | null = null;
    if (qr.encodedImage) {
      const binary = atob(qr.encodedImage);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const filePath = `${tenantId}/${paymentId}.png`;
      await sb.storage.from("qrcodes").upload(filePath, bytes.buffer, {
        contentType: "image/png", upsert: true,
      });
      const { data: urlData } = sb.storage.from("qrcodes").getPublicUrl(filePath);
      pixQrCodeUrl = urlData.publicUrl;
    }
    return { pixQrCodeUrl, pixCopiaECola: qr.payload || null };
  } catch {
    return { pixQrCodeUrl: null, pixCopiaECola: null };
  }
}

// ─── Per-tenant processing ────────────────────────────────────────────────────

interface ProcessResult {
  tenantId: string;
  generated: number;
  skipped: number;
  errors: string[];
}

async function processTenant(
  sb: ReturnType<typeof adminClient>,
  tenantId: string,
  diasAtrasoMin: number,
): Promise<ProcessResult> {
  const result: ProcessResult = { tenantId, generated: 0, skipped: 0, errors: [] };

  // ── Get Asaas credentials ─────────────────────────────────────────────────
  let apiKey: string;
  let baseUrl: string;
  try {
    const client = await getAsaasClient(sb, tenantId);
    apiKey = client.apiKey;
    baseUrl = client.baseUrl;
  } catch (err) {
    if (err instanceof EncryptionKeyNotConfiguredError || err instanceof DecryptionFailedError) {
      result.errors.push(`tenant ${tenantId}: credenciais Asaas não configuradas`);
      return result;
    }
    result.errors.push(`tenant ${tenantId}: ${String(err)}`);
    return result;
  }

  // ── Find eligible cases ───────────────────────────────────────────────────
  // "último contato > dias_atraso_min": cases where last contact (or creation)
  // was at least diasAtrasoMin days ago and no pending payment exists.
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - diasAtrasoMin);
  const cutoffIso = cutoff.toISOString();

  const { data: cases, error: casesErr } = await sb
    .from("collection_cases")
    .select(`
      id, total_debt, debtor_id, last_contact_at, created_at,
      debtors!inner(id, name, document_number, email, phone_primary,
                    address_street, address_city, address_state, address_zip)
    `)
    .eq("tenant_id", tenantId)
    .gt("total_debt", 0)
    .is("deleted_at", null)
    .not("stage", "in", '("encerrado","pago")')
    .or(`last_contact_at.lt.${cutoffIso},and(last_contact_at.is.null,created_at.lt.${cutoffIso})`);

  if (casesErr || !cases || cases.length === 0) return result;

  // ── For each case, check existing pending payment ─────────────────────────
  for (const c of cases as any[]) {
    try {
      const { data: existing } = await sb
        .from("asaas_payments")
        .select("id")
        .eq("caso_id", c.id)
        .eq("tenant_id", tenantId)
        .in("status", ["pendente", "aguardando"])
        .limit(1)
        .maybeSingle();

      if (existing) {
        result.skipped++;
        continue;
      }

      const debtor = c.debtors;

      // Create or find Asaas customer
      const customerId = await findOrCreateCustomer(apiKey, baseUrl, sb, debtor, tenantId);

      // Payment due tomorrow
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 1);

      const description = `Cobrança automática — ${debtor.name}`;
      const externalRef = `auto-${c.id}`;

      const { id: gwPaymentId, invoiceUrl } = await createPixPayment(
        apiKey, baseUrl, customerId,
        Number(c.total_debt),
        dueDate,
        description,
        externalRef,
      );

      // Fetch QR code (best-effort)
      const { pixQrCodeUrl, pixCopiaECola } = await fetchQrCode(
        apiKey, baseUrl, gwPaymentId, sb, tenantId,
      );

      // Persist in asaas_payments
      await sb.from("asaas_payments").insert({
        tenant_id: tenantId,
        caso_id: c.id,
        acordo_id: null,
        devedor_id: debtor.id,
        gateway: "asaas",
        gateway_payment_id: gwPaymentId,
        gateway_customer_id: customerId,
        valor: Number(c.total_debt),
        vencimento: formatDateBR(dueDate),
        tipo: "avista",
        numero_parcela: 1,
        total_parcelas: 1,
        status: "pendente",
        pix_qr_code_url: pixQrCodeUrl,
        pix_copia_cola: pixCopiaECola,
        link_pagamento: invoiceUrl || null,
      });

      result.generated++;
    } catch (err) {
      result.errors.push(`caso ${c.id}: ${String(err)}`);
    }
  }

  return result;
}

// ─── Main handler ─────────────────────────────────────────────────────────────

serve(guardedHandler(JOB_NAME, async () => {
  const sb = adminClient();

  // ── cron_job_health: mark running ─────────────────────────────────────────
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
    // ── Load active auto-charge configs ──────────────────────────────────────
    const { data: configs, error: cfgErr } = await sb
      .from("tenant_auto_charge_config")
      .select("tenant_id, dias_atraso_min")
      .eq("ativo", true);

    if (cfgErr) throw new Error(`Falha ao carregar configs: ${cfgErr.message}`);
    if (!configs || configs.length === 0) {
      await sb.from("cron_job_health").update({
        last_success_at: new Date().toISOString(),
        consecutive_failures: 0,
        status: "healthy",
        total_runs: (cronJob?.total_runs || 0) + 1,
      }).eq("job_name", JOB_NAME);
      return okResponse({ skipped: true, reason: "no_active_configs" });
    }

    // ── Process each tenant ───────────────────────────────────────────────────
    const results: ProcessResult[] = [];
    for (const cfg of configs as any[]) {
      const r = await processTenant(sb, cfg.tenant_id, cfg.dias_atraso_min);
      results.push(r);
    }

    const totalGenerated = results.reduce((s, r) => s + r.generated, 0);
    const totalSkipped   = results.reduce((s, r) => s + r.skipped, 0);
    const allErrors      = results.flatMap(r => r.errors);

    // ── Audit log (one entry per run) ────────────────────────────────────────
    await sb.from("audit_logs").insert({
      entity_type: "system",
      action: "cron.overdue_auto_charge",
      action_description:
        `Auto-cobrança: ${totalGenerated} PIX gerados, ${totalSkipped} já existentes, ` +
        `${allErrors.length} erros — ${configs.length} tenant(s) processados`,
      actor_type: "system",
      source: JOB_NAME,
      criticality: allErrors.length > 0 ? "medium" : "low",
    });

    // ── cron_job_health: mark healthy ────────────────────────────────────────
    await sb.from("cron_job_health").update({
      last_success_at: new Date().toISOString(),
      consecutive_failures: 0,
      status: "healthy",
      total_runs: (cronJob?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({
      success: true,
      tenants_processed: configs.length,
      generated: totalGenerated,
      skipped: totalSkipped,
      errors: allErrors.slice(0, 50),
    });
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
