import {
  guardedHandler,
  adminClient,
  okResponse,
  isAuthorizedInternal,
} from "../_shared/guardrails.ts";

/**
 * PROCESS-MESSAGE-QUEUE — v3 (delay + grouping + retry)
 *
 * Runs every minute via cron. For each debtor with pending messages
 * whose 60s timer has expired (scheduled_at <= NOW()), it:
 * 1. Groups ALL pending messages for that debtor
 * 2. Concatenates them in chronological order
 * 3. Calls ai-agent with the combined message (from_queue: true)
 * 4. Marks all grouped messages as "done" (ou reagenda com backoff se falha transitória).
 *
 * Timer logic: every new message resets scheduled_at to NOW()+60s
 * for ALL pending messages of the same debtor. So messages are only
 * processed once 60s of silence has passed.
 *
 * Retry: retry_count, max_retries, scheduled_at, error_message (v3).
 */

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

/** Backoff após falha transitória; índice = newRetry - 1 (1ª falha → 60s). */
const RETRY_BACKOFF_SEC = [60, 300, 1800];

Deno.serve(guardedHandler("process-message-queue", async (req) => {
  // ── AUTH: service role JWT (decoded) or internal edge secret ──
  if (!isAuthorizedInternal(req)) {
    return okResponse({ ok: false, error: "unauthorized" });
  }

  const sb = adminClient();
  const now = new Date().toISOString();

  // 1. Find debtors with messages ready to process (scheduled_at <= NOW)
  const { data: readyDebtors, error: queryErr } = await sb
    .from("message_queue")
    .select("debtor_id")
    .eq("status", "pending")
    .lte("scheduled_at", now)
    .order("created_at", { ascending: true })
    .limit(100);

  if (queryErr) {
    console.error("Query ready debtors failed:", queryErr.message);
    return okResponse({ processed: 0, error: queryErr.message });
  }

  if (!readyDebtors || readyDebtors.length === 0) {
    return okResponse({ processed: 0, message: "no_ready_messages" });
  }

  const debtorIds = [...new Set(readyDebtors.map((r: { debtor_id: string }) => r.debtor_id))];
  let totalProcessed = 0;
  const results: Array<{ debtor_id: string; status: string; count?: number }> = [];

  for (const debtorId of debtorIds) {
    try {
      // 2. Check if debtor still has messages waiting (timer not expired yet)
      //    If ANY message for this debtor has scheduled_at > NOW, skip — timer still running
      const { data: futureMsg } = await sb
        .from("message_queue")
        .select("id")
        .eq("debtor_id", debtorId)
        .eq("status", "pending")
        .gt("scheduled_at", now)
        .limit(1)
        .maybeSingle();

      if (futureMsg) {
        results.push({ debtor_id: debtorId, status: "timer_active" });
        continue;
      }

      // 3. Lock all pending messages for this debtor
      const { data: messages, error: lockErr } = await sb
        .from("message_queue")
        .update({ status: "processing", updated_at: now })
        .eq("debtor_id", debtorId)
        .eq("status", "pending")
        .select("id, tenant_id, case_id, message_content, sender_phone, created_at, retry_count, max_retries")
        .order("created_at", { ascending: true });

      if (lockErr || !messages || messages.length === 0) {
        results.push({ debtor_id: debtorId, status: "no_messages_or_locked" });
        continue;
      }

      // 4. Group messages into a single string
      let combinedMessage: string;
      if (messages.length === 1) {
        combinedMessage = messages[0].message_content;
      } else {
        combinedMessage = `[O cliente enviou ${messages.length} mensagens seguidas]\n` +
          messages.map((m: any, i: number) => `${i + 1}. ${m.message_content}`).join("\n");
      }

      const firstMsg = messages[0];
      const phone = firstMsg.sender_phone;
      const tenantId = firstMsg.tenant_id;
      const caseId = firstMsg.case_id;

      console.log(`Processing ${messages.length} grouped messages for debtor ${debtorId}: "${combinedMessage.substring(0, 120)}"`);

      // 5. Call ai-agent with combined message
      try {
        const resp = await fetch(`${SUPABASE_URL}/functions/v1/ai-agent`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          },
          body: JSON.stringify({
            // Z-API webhook format so ai-agent recognizes it
            phone,
            text: { message: combinedMessage },
            from_queue: true,
            message: combinedMessage,
            case_id: caseId,
            tenant_id: tenantId,
          }),
        });

        const result = await resp.json().catch(() => null) as Record<string, unknown> | null;

        // Resposta ai-agent:
        // - HTTP 200 + ok === true → done
        // - HTTP 200 + ok === false + error === internal_error_handled → done (fallback já enviado)
        // - HTTP 200 + ok === false + outro erro → failed (sem retry; erro de negócio)
        // - HTTP !== 200 → throw → retry / failed após limite
        if (!resp.ok) {
          throw new Error(`ai-agent HTTP ${resp.status}: ${JSON.stringify(result).substring(0, 200)}`);
        }

        const isHandledInternalError =
          result?.ok === false && result?.error === "internal_error_handled";
        const isSuccess = result?.ok === true || isHandledInternalError;

        const msgIds = messages.map((m: any) => m.id);

        if (isSuccess) {
          await sb
            .from("message_queue")
            .update({ status: "done", processed_at: now, updated_at: now, retry_count: 0, error_message: null })
            .in("id", msgIds);
          results.push({ debtor_id: debtorId, status: "done", count: messages.length });
          totalProcessed += messages.length;
          if (isHandledInternalError) {
            console.log(`ai-agent internal_error_handled for debtor ${debtorId} — queue marked done (fallback path).`);
          }
        } else {
          const detail = result ? JSON.stringify(result).substring(0, 500) : "empty or invalid JSON body";
          console.error(`ai-agent application error (HTTP 200) for debtor ${debtorId}:`, detail);
          for (const id of msgIds) {
            await sb
              .from("message_queue")
              .update({
                status: "failed",
                error_message: detail.substring(0, 500),
                processed_at: now,
                updated_at: now,
              })
              .eq("id", id);
          }
          results.push({ debtor_id: debtorId, status: "failed", count: messages.length });
        }
      } catch (aiErr) {
        // Falha transitória: incrementa retry_count, agenda scheduled_at (backoff) ou failed terminal.
        const errMsg = aiErr instanceof Error ? aiErr.message : String(aiErr);
        console.error(`ai-agent call failed for debtor ${debtorId}:`, errMsg);

        const msgIds = messages.map((m: { id: string }) => m.id);
        const maxRetriesInBatch = Math.min(
          ...messages.map((m: { max_retries?: number }) => Math.max(1, Number(m.max_retries) || 3)),
        );
        const maxPriorRetry = Math.max(
          0,
          ...messages.map((m: { retry_count?: number }) => Number(m.retry_count) || 0),
        );
        const newRetry = maxPriorRetry + 1;
        const isFinal = newRetry >= maxRetriesInBatch;

        if (isFinal) {
          await sb
            .from("message_queue")
            .update({
              status: "failed",
              retry_count: newRetry,
              error_message: errMsg.substring(0, 500),
              processed_at: now,
              updated_at: now,
            })
            .in("id", msgIds);
          results.push({ debtor_id: debtorId, status: "failed_exhausted", count: messages.length });
        } else {
          const delayIdx = Math.min(newRetry - 1, RETRY_BACKOFF_SEC.length - 1);
          const delaySec = RETRY_BACKOFF_SEC[delayIdx] ?? 1800;
          const nextAt = new Date(Date.now() + delaySec * 1000).toISOString();
          await sb
            .from("message_queue")
            .update({
              status: "pending",
              retry_count: newRetry,
              error_message: errMsg.substring(0, 500),
              scheduled_at: nextAt,
              updated_at: now,
            })
            .in("id", msgIds);
          results.push({ debtor_id: debtorId, status: "scheduled_retry", count: messages.length });
        }
      }
    } catch (outerErr) {
      console.error(`Outer error for debtor ${debtorId}:`, outerErr);
      results.push({ debtor_id: debtorId, status: "error" });
    }
  }

  return okResponse({ processed: totalProcessed, debtors: debtorIds.length, results });
}));
