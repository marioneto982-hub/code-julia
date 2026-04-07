/**
 * PROCESS-ASAAS-WEBHOOK-POST — retry estruturado para side-effects após payment-webhook.
 * Tabela: public.asaas_webhook_post_jobs (cron pg_cron).
 */
import {
  guardedHandler,
  adminClient,
  okResponse,
  isAuthorizedInternal,
} from "../_shared/guardrails.ts";
import { sendText, formatPhone } from "../_shared/zapi.ts";

type PostPayload = {
  send_payment_link?: { payment_id: string; tenant_id: string };
  acordo_confirm?: { phone: string; tenant_id: string; caso_id: string; nome: string };
  case_charge_notify?: {
    charge_id: string;
    case_id: string;
    tenant_id: string;
    phone: string;
    nome: string;
    amount_label: string;
  };
  overdue_message?: {
    phone: string;
    tenant_id: string;
    caso_id: string;
    nome: string;
    valor_text: string;
  };
};

type PostState = {
  send_link_done?: boolean;
  acordo_msg_done?: boolean;
  case_charge_done?: boolean;
  overdue_msg_done?: boolean;
};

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

async function persistState(sb: ReturnType<typeof adminClient>, jobId: string, state: PostState) {
  await sb.from("asaas_webhook_post_jobs").update({
    state: state as unknown as Record<string, unknown>,
    updated_at: new Date().toISOString(),
  }).eq("id", jobId);
}

async function callSendPaymentLink(paymentId: string, tenantId: string): Promise<void> {
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-payment-link`;
  const res = await fetch(url, {
    method: "POST",
    headers: internalFetchHeaders(),
    body: JSON.stringify({ payment_id: paymentId, tenant_id: tenantId }),
  });
  const data = await res.json().catch(() => ({})) as { success?: boolean };
  if (!res.ok || data.success === false) {
    throw new Error(`send-payment-link failed: ${JSON.stringify(data).slice(0, 500)}`);
  }
}

async function callSendMessage(
  phone: string,
  message: string,
  tenantId: string,
  casoId?: string | null,
): Promise<void> {
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
  const body: Record<string, unknown> = {
    action: "send",
    phone,
    tenant_id: tenantId,
    message,
  };
  if (casoId) body.case_id = casoId;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
    },
    body: JSON.stringify(body),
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
    payload: unknown;
    state: unknown;
  },
): Promise<void> {
  const p = job.payload as PostPayload;
  let state: PostState = { ...(job.state as PostState || {}) };

  const markSkipped = async () => {
    let dirty = false;
    if (!p.send_payment_link && !state.send_link_done) {
      state.send_link_done = true;
      dirty = true;
    }
    if (!p.acordo_confirm && !state.acordo_msg_done) {
      state.acordo_msg_done = true;
      dirty = true;
    }
    if (!p.case_charge_notify && !state.case_charge_done) {
      state.case_charge_done = true;
      dirty = true;
    }
    if (!p.overdue_message && !state.overdue_msg_done) {
      state.overdue_msg_done = true;
      dirty = true;
    }
    if (dirty) await persistState(sb, job.id, state);
  };

  await markSkipped();

  if (p.send_payment_link && !state.send_link_done) {
    await callSendPaymentLink(p.send_payment_link.payment_id, p.send_payment_link.tenant_id);
    state.send_link_done = true;
    await persistState(sb, job.id, state);
  }

  if (p.acordo_confirm && !state.acordo_msg_done) {
    const a = p.acordo_confirm;
    await callSendMessage(
      a.phone,
      `Sr./Sra. ${a.nome}, pagamento confirmado! ✅ Obrigada pela confiança.`,
      a.tenant_id,
      a.caso_id,
    );
    state.acordo_msg_done = true;
    await persistState(sb, job.id, state);
  }

  if (p.case_charge_notify && !state.case_charge_done) {
    const c = p.case_charge_notify;
    await sendText(
      formatPhone(c.phone),
      `✅ Pagamento de ${c.amount_label} confirmado! Obrigado, ${c.nome}.`,
    );
    const { error: insErr } = await sb.from("case_interactions").insert({
      tenant_id: c.tenant_id,
      case_id: c.case_id,
      channel: "whatsapp",
      emitter_type: "system",
      emitter_name: "payment-webhook",
      content: `Confirmação de pagamento: ${c.amount_label}`,
      content_type: "text",
      delivery_status: "sent",
      metadata: { case_charge_id: c.charge_id, event: "PAYMENT_RECEIVED" },
    });
    if (insErr) throw new Error(`case_interactions: ${insErr.message}`);
    state.case_charge_done = true;
    await persistState(sb, job.id, state);
  }

  if (p.overdue_message && !state.overdue_msg_done) {
    const o = p.overdue_message;
    await callSendMessage(
      o.phone,
      `Sr./Sra. ${o.nome}, notei que o pagamento de ${o.valor_text} venceu. Ainda consigo te ajudar a regularizar. Posso gerar um novo link?`,
      o.tenant_id,
      o.caso_id,
    );
    state.overdue_msg_done = true;
    await persistState(sb, job.id, state);
  }
}

Deno.serve(guardedHandler("process-asaas-webhook-post", async (req) => {
  if (!isAuthorizedInternal(req)) {
    return okResponse({ ok: false, error: "unauthorized" });
  }

  const sb = adminClient();
  const now = new Date().toISOString();
  const JOB = "process-asaas-webhook-post";

  const { data: jobs, error: qErr } = await sb.from("asaas_webhook_post_jobs")
    .select("id, attempt_count, max_retries, payload, state, status")
    .or(`status.eq.pending,and(status.eq.failed,next_retry_at.lte.${now})`)
    .order("created_at", { ascending: true })
    .limit(25);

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
      await sb.from("asaas_webhook_post_jobs").update({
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

      await sb.from("asaas_webhook_post_jobs").update({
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
