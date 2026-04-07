import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

const JOB_NAME = "deliver-outbound-webhook";

Deno.serve(guardedHandler("deliver-outbound-webhook", async () => {
  const supabase = adminClient();

  const { data: job } = await supabase.from("cron_job_health").select("total_runs, consecutive_failures").eq("job_name", JOB_NAME).single();
  await supabase.from("cron_job_health").update({ last_run_at: new Date().toISOString(), status: "running" }).eq("job_name", JOB_NAME);

  try {
    const now = new Date().toISOString();
    const { data: deliveries, error } = await supabase
      .from("outbound_webhook_deliveries")
      .select("*, config:outbound_webhook_configs(*)")
      .or(`status.eq.pending,and(status.eq.failed,next_retry_at.lte.${now})`)
      .limit(50);

    if (error) throw error;
    if (!deliveries || deliveries.length === 0) {
      await supabase.from("cron_job_health").update({ last_success_at: now, consecutive_failures: 0, status: "healthy", total_runs: (job?.total_runs || 0) + 1 }).eq("job_name", JOB_NAME);
      return okResponse({ processed: 0 });
    }

    let successCount = 0;
    let failCount = 0;

    for (const delivery of deliveries) {
      const config = delivery.config;
      if (!config || !config.active) continue;

      try {
        const timestamp = Math.floor(Date.now() / 1000).toString();
        const payloadStr = JSON.stringify(delivery.payload);

        const encoder = new TextEncoder();
        const key = await crypto.subtle.importKey(
          "raw",
          encoder.encode(config.secret_key_ref),
          { name: "HMAC", hash: "SHA-256" },
          false,
          ["sign"]
        );
        const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${payloadStr}`));
        const hmacHex = Array.from(new Uint8Array(signature)).map(b => b.toString(16).padStart(2, "0")).join("");

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), (config.timeout_seconds || 10) * 1000);

        const response = await fetch(config.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-RecuperaCRM-Signature": `sha256=${hmacHex}`,
            "X-RecuperaCRM-Timestamp": timestamp,
            "User-Agent": "RecuperaCRM-Webhook/1.0",
          },
          body: payloadStr,
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        const responseBody = await response.text();

        if (response.ok) {
          await supabase.from("outbound_webhook_deliveries").update({
            status: "success",
            last_http_status: response.status,
            last_response_body: responseBody.slice(0, 1000),
            last_attempt_at: now,
            delivered_at: now,
            attempt_count: (delivery.attempt_count || 0) + 1,
          }).eq("id", delivery.id);
          successCount++;
        } else {
          throw new Error(`HTTP ${response.status}: ${responseBody.slice(0, 500)}`);
        }
      } catch (err) {
        const newAttempt = (delivery.attempt_count || 0) + 1;
        const maxRetries = config?.retry_count || 3;
        const isExhausted = newAttempt >= maxRetries;

        const retryDelays = [30, 300, 1800];
        const delaySec = retryDelays[Math.min(newAttempt - 1, retryDelays.length - 1)] || 1800;
        const nextRetry = new Date(Date.now() + delaySec * 1000).toISOString();

        await supabase.from("outbound_webhook_deliveries").update({
          status: isExhausted ? "exhausted" : "failed",
          last_response_body: String(err).slice(0, 1000),
          last_attempt_at: now,
          attempt_count: newAttempt,
          next_retry_at: isExhausted ? null : nextRetry,
        }).eq("id", delivery.id);

        failCount++;
      }
    }

    await supabase.from("cron_job_health").update({
      last_success_at: now,
      consecutive_failures: 0,
      status: "healthy",
      total_runs: (job?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);

    return okResponse({ processed: deliveries.length, success: successCount, failed: failCount });
  } catch (err) {
    const failures = (job?.consecutive_failures || 0) + 1;
    await supabase.from("cron_job_health").update({
      last_failure_at: new Date().toISOString(),
      last_failure_error: String(err).slice(0, 500),
      consecutive_failures: failures,
      status: failures >= 3 ? "failed" : "degraded",
      total_runs: (job?.total_runs || 0) + 1,
    }).eq("job_name", JOB_NAME);
    return okResponse({ ok: false, note: "internal_error_handled", error: "webhook_delivery_failed" });
  }
}));
