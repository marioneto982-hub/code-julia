import {
  guardedHandler,
  adminClient,
  okResponse,
  errorResponse,
  logStart,
  logEnd,
  logError,
} from "../_shared/guardrails.ts";
import {
  buildAiAgentDispatchPayload,
  extractAiAgentDispatchError,
} from "../_shared/ai-agent-dispatch.ts";

/**
 * PROCESS-MESSAGE-QUEUE
 * 
 * Picks ONE pending message per debtor, locks it as "processing",
 * invokes the ai-agent logic, then marks it "done" or "failed".
 * 
 * Can be called:
 *  - By a cron (every 5-10s) with no body
 *  - By the inbound webhook with { debtor_id } to process immediately
 */

Deno.serve(guardedHandler("process-message-queue", async (req) => {
  const sb = adminClient();
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const targetDebtorId: string | undefined = body.debtor_id;
  const closedStagesFilter = "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)";

  async function resolveCaseIdForMessage(msg: {
    case_id?: string | null;
    debtor_id: string;
    tenant_id: string;
  }) {
    if (msg.case_id) return msg.case_id;

    const { data: activeCase, error: activeCaseError } = await sb
      .from("collection_cases")
      .select("id")
      .eq("debtor_id", msg.debtor_id)
      .eq("tenant_id", msg.tenant_id)
      .is("deleted_at", null)
      .not("stage", "in", closedStagesFilter)
      .order("updated_at", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (activeCaseError) {
      throw new Error(`Failed to resolve active case: ${activeCaseError.message}`);
    }

    if (activeCase?.id) return activeCase.id;

    const { data: latestCase, error: latestCaseError } = await sb
      .from("collection_cases")
      .select("id")
      .eq("debtor_id", msg.debtor_id)
      .eq("tenant_id", msg.tenant_id)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestCaseError) {
      throw new Error(`Failed to resolve fallback case: ${latestCaseError.message}`);
    }

    return latestCase?.id ?? null;
  }

  // 1. Find debtors with pending messages
  let query = sb
    .from("message_queue")
    .select("debtor_id")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(50);

  if (targetDebtorId) {
    query = query.eq("debtor_id", targetDebtorId);
  }

  const { data: pendingRows, error: pendingError } = await query;

  if (pendingError) {
    return errorResponse("Failed to query pending messages: " + pendingError.message, 500);
  }

  if (!pendingRows || pendingRows.length === 0) {
    return okResponse({ processed: 0, message: "no_pending_messages" });
  }

  // Unique debtor IDs
  const debtorIds = [...new Set(pendingRows.map((r: { debtor_id: string }) => r.debtor_id))];

  let totalProcessed = 0;
  const results: Array<{ debtor_id: string; status: string; message_id?: string }> = [];

  for (const debtorId of debtorIds) {
    const ctx = { functionName: "process-message-queue", action: "process_debtor", entityId: debtorId };

    try {
      // 2. Pick the oldest pending message for this debtor
      const { data: msg, error: pickError } = await sb
        .from("message_queue")
        .select("*")
        .eq("debtor_id", debtorId)
        .eq("status", "pending")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (pickError || !msg) {
        results.push({ debtor_id: debtorId, status: "no_message" });
        continue;
      }

      // 3. Atomically mark as "processing" (optimistic lock)
      const { data: locked, error: lockError } = await sb
        .from("message_queue")
        .update({ status: "processing", updated_at: new Date().toISOString() })
        .eq("id", msg.id)
        .eq("status", "pending") // only if still pending
        .select("id")
        .maybeSingle();

      if (lockError || !locked) {
        // Another worker already picked it
        results.push({ debtor_id: debtorId, status: "already_locked" });
        continue;
      }

      logStart({ ...ctx, extra: { queueId: msg.id } });
      const startTime = Date.now();

      // 4. Invoke ai-agent with the message content
      try {
        const resolvedCaseId = await resolveCaseIdForMessage(msg);
        if (!resolvedCaseId) {
          throw new Error(`No collection case found for debtor ${msg.debtor_id}`);
        }

        const aiPayload = buildAiAgentDispatchPayload(msg, resolvedCaseId);

        const { data: aiResult, error: aiError } = await sb.functions.invoke("ai-agent", {
          body: aiPayload,
        });

        if (aiError) throw new Error(`ai-agent error: ${aiError.message}`);
        const businessError = extractAiAgentDispatchError(aiResult);
        if (businessError) {
          throw new Error(`ai-agent rejected queue message: ${businessError}`);
        }

        // 5. Mark as done
        await sb
          .from("message_queue")
          .update({
            status: "done",
            processed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", msg.id);

        const duration = Date.now() - startTime;
        logEnd(ctx, duration, true);
        results.push({ debtor_id: debtorId, status: "done", message_id: msg.id });
        totalProcessed++;
      } catch (processError) {
        // Mark as failed or retry
        const newRetry = (msg.retry_count || 0) + 1;
        const isFinal = newRetry >= (msg.max_retries || 3);

        await sb
          .from("message_queue")
          .update({
            status: isFinal ? "failed" : "pending",
            retry_count: newRetry,
            error_message: processError instanceof Error ? processError.message : String(processError),
            updated_at: new Date().toISOString(),
            ...(isFinal ? { processed_at: new Date().toISOString() } : {}),
          })
          .eq("id", msg.id);

        const duration = Date.now() - startTime;
        logError(ctx, processError);
        logEnd(ctx, duration, false);
        results.push({ debtor_id: debtorId, status: isFinal ? "failed" : "retry" });
      }
    } catch (outerError) {
      logError(ctx, outerError);
      results.push({ debtor_id: debtorId, status: "error" });
    }
  }

  return okResponse({ processed: totalProcessed, results });
}));
