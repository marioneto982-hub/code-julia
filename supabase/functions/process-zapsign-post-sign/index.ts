/**
 * PROCESS-ZAPSIGN-POST-SIGN — retry estruturado para side-effects após doc_signed no ZapSign.
 * Acoplado à tabela public.zapsign_post_sign_jobs (cron pg_cron → esta função).
 */
import {
  guardedHandler,
  adminClient,
  okResponse,
  isAuthorizedInternal,
} from "../_shared/guardrails.ts";

type GeneratePaymentPayload = {
  caso_id: string;
  acordo_id: string;
  tenant_id: string;
  tipo_acordo: string;
  valor_total: number;
  valor_entrada: number;
  numero_parcelas: number;
  valor_parcela: number;
  data_entrada: string | null;
};

type PostSignPayload = {
  generate_payment: GeneratePaymentPayload;
  debtor_phone: string | null;
  debtor_name: string;
  manager_notification: { title: string; message: string; link: string };
};

type PostSignState = {
  payment_ids?: string[];
  send_link_done?: boolean;
  debtor_notify_done?: boolean;
  manager_notify_done?: boolean;
};

/** Mesma família de backoff que deliver-outbound-webhook (s). */
const RETRY_DELAYS_SEC = [30, 300, 1800];

function backoffSec(attemptIndex0: number): number {
  return RETRY_DELAYS_SEC[Math.min(attemptIndex0, RETRY_DELAYS_SEC.length - 1)];
}

function internalFetchHeaders(): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
    "X-Internal-Secret": Deno.env.get("INTERNAL_EDGE_SECRET") ?? "",
  };
}

async function persistState(sb: ReturnType<typeof adminClient>, jobId: string, state: PostSignState) {
  await sb.from("zapsign_post_sign_jobs").update({
    state: state as unknown as Record<string, unknown>,
    updated_at: new Date().toISOString(),
  }).eq("id", jobId);
}

async function loadExistingPaymentIds(
  sb: ReturnType<typeof adminClient>,
  tenantId: string,
  acordoId: string,
): Promise<string[]> {
  const { data, error } = await sb.from("asaas_payments")
    .select("id, numero_parcela")
    .eq("tenant_id", tenantId)
    .eq("acordo_id", acordoId)
    .order("numero_parcela", { ascending: true, nullsFirst: true });
  if (error) throw new Error(`load payments: ${error.message}`);
  return (data ?? []).map((r: { id: string }) => r.id);
}

async function callGeneratePayment(body: GeneratePaymentPayload): Promise<string[]> {
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/generate-payment`;
  const res = await fetch(url, {
    method: "POST",
    headers: internalFetchHeaders(),
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch { /* ignore */ }
  if (!res.ok) {
    throw new Error(`generate-payment ${res.status}: ${text.slice(0, 800)}`);
  }
  const ids = data.payment_ids as string[] | undefined;
  if (!ids?.length) throw new Error("generate-payment: missing payment_ids");
  return ids;
}

async function callSendPaymentLink(paymentId: string, tenantId: string): Promise<void> {
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-payment-link`;
  const res = await fetch(url, {
    method: "POST",
    headers: internalFetchHeaders(),
    body: JSON.stringify({ payment_id: paymentId, tenant_id: tenantId }),
  });
  const data = await res.json().catch(() => ({})) as { success?: boolean; error?: string };
  if (!res.ok || data.success === false) {
    throw new Error(`send-payment-link failed: ${JSON.stringify(data).slice(0, 500)}`);
  }
}

async function callSendMessage(
  phone: string,
  message: string,
  tenantId: string,
): Promise<void> {
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
    },
    body: JSON.stringify({
      action: "send",
      phone,
      tenant_id: tenantId,
      message,
    }),
  });
  const data = await res.json().catch(() => ({})) as { success?: boolean; reason?: string };
  if (!res.ok) {
    throw new Error(`send-message HTTP ${res.status}: ${JSON.stringify(data).slice(0, 500)}`);
  }
  if (data.success === false) {
    throw new Error(`send-message declined: ${data.reason ?? JSON.stringify(data)}`);
  }
}

async function processJob(
  sb: ReturnType<typeof adminClient>,
  job: {
    id: string;
    attempt_count: number;
    max_retries: number;
    payload: unknown;
    state: unknown;
  },
): Promise<void> {
  const payload = job.payload as PostSignPayload;
  const gp = payload.generate_payment;
  let state: PostSignState = { ...(job.state as PostSignState || {}) };

  if (!state.payment_ids?.length) {
    const existing = await loadExistingPaymentIds(sb, gp.tenant_id, gp.acordo_id);
    if (existing.length > 0) {
      state.payment_ids = existing;
      await persistState(sb, job.id, state);
    } else {
      state.payment_ids = await callGeneratePayment(gp);
      await persistState(sb, job.id, state);
    }
  }

  const firstId = state.payment_ids![0];
  if (!firstId) throw new Error("no payment id for send-payment-link");

  if (!state.send_link_done) {
    await callSendPaymentLink(firstId, gp.tenant_id);
    state.send_link_done = true;
    await persistState(sb, job.id, state);
  }

  const rawPhone = payload.debtor_phone;
  if (rawPhone && !state.debtor_notify_done) {
    const nome = payload.debtor_name || "Senhor(a)";
    await callSendMessage(
      rawPhone,
      `✅ Confissão assinada! Obrigado, ${nome}. Em breve você receberá o link de pagamento.`,
      gp.tenant_id,
    );
    state.debtor_notify_done = true;
    await persistState(sb, job.id, state);
  } else if (!rawPhone) {
    state.debtor_notify_done = true;
    await persistState(sb, job.id, state);
  }

  if (!state.manager_notify_done) {
    const n = payload.manager_notification;
    const { error } = await sb.from("notifications").insert({
      tenant_id: gp.tenant_id,
      type: "acordo_assinado",
      title: n.title,
      message: n.message,
      link: n.link,
      read: false,
    });
    if (error) throw new Error(`notifications insert: ${error.message}`);
    state.manager_notify_done = true;
    await persistState(sb, job.id, state);
  }
}

Deno.serve(guardedHandler("process-zapsign-post-sign", async (req) => {
  if (!isAuthorizedInternal(req)) {
    return okResponse({ ok: false, error: "unauthorized" });
  }

  const sb = adminClient();
  const now = new Date().toISOString();
  const JOB = "process-zapsign-post-sign";

  const { data: jobs, error: qErr } = await sb.from("zapsign_post_sign_jobs")
    .select("id, attempt_count, max_retries, payload, state, status")
    .or(`status.eq.pending,and(status.eq.failed,next_retry_at.lte.${now})`)
    .order("created_at", { ascending: true })
    .limit(20);

  if (qErr) {
    console.error(JSON.stringify({ origin: JOB, error: qErr.message }));
    return okResponse({ processed: 0, error: qErr.message });
  }

  if (!jobs?.length) {
    return okResponse({ processed: 0 });
  }

  let ok = 0;
  let fail = 0;

  for (const row of jobs) {
    const job = row as typeof row & {
      id: string;
      attempt_count: number;
      max_retries: number;
      payload: unknown;
      state: unknown;
    };
    try {
      await processJob(sb, job);
      await sb.from("zapsign_post_sign_jobs").update({
        status: "success",
        last_error: null,
        next_retry_at: null,
        last_attempt_at: now,
        updated_at: now,
      }).eq("id", job.id);
      ok++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const newAttempt = job.attempt_count + 1;
      const exhausted = newAttempt >= job.max_retries;
      const delay = backoffSec(newAttempt - 1);
      const nextAt = exhausted ? null : new Date(Date.now() + delay * 1000).toISOString();

      await sb.from("zapsign_post_sign_jobs").update({
        status: exhausted ? "exhausted" : "failed",
        attempt_count: newAttempt,
        last_error: msg.slice(0, 2000),
        last_attempt_at: now,
        next_retry_at: nextAt,
        updated_at: now,
      }).eq("id", job.id);

      console.error(JSON.stringify({
        origin: JOB,
        job_id: job.id,
        attempt: newAttempt,
        exhausted,
        error: msg.slice(0, 500),
      }));
      fail++;
    }
  }

  return okResponse({ processed: jobs.length, success: ok, failed: fail });
}));
