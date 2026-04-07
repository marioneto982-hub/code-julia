import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  guardedHandler, adminClient, corsHeaders,
  logStart, logEnd, logError, auditError,
  isDuplicate, duplicateResponse, okResponse, errorResponse,
} from "../_shared/guardrails.ts";

const JOB_NAME = "monthly-commission-report";

function addMonths(dateStr: string, months: number) {
  const date = new Date(`${dateStr}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}

function getPreviousMonthRange(referenceDate: string) {
  const ref = new Date(`${referenceDate}T00:00:00Z`);
  const firstOfCurrentMonth = new Date(Date.UTC(ref.getUTCFullYear(), ref.getUTCMonth(), 1));
  const firstOfPreviousMonth = new Date(Date.UTC(firstOfCurrentMonth.getUTCFullYear(), firstOfCurrentMonth.getUTCMonth() - 1, 1));
  const lastOfPreviousMonth = new Date(Date.UTC(firstOfCurrentMonth.getUTCFullYear(), firstOfCurrentMonth.getUTCMonth(), 0));
  return {
    period_start: firstOfPreviousMonth.toISOString().slice(0, 10),
    period_end: lastOfPreviousMonth.toISOString().slice(0, 10),
  };
}

async function markCronRunning(sb: ReturnType<typeof adminClient>) {
  const { data: cronJob } = await sb
    .from("cron_job_health")
    .select("total_runs, consecutive_failures")
    .eq("job_name", JOB_NAME)
    .maybeSingle();

  await sb
    .from("cron_job_health")
    .update({
      last_run_at: new Date().toISOString(),
      status: "running",
      updated_at: new Date().toISOString(),
    })
    .eq("job_name", JOB_NAME);

  return cronJob;
}

async function markCronSuccess(sb: ReturnType<typeof adminClient>, cronJob: { total_runs?: number; consecutive_failures?: number } | null) {
  await sb
    .from("cron_job_health")
    .update({
      last_success_at: new Date().toISOString(),
      total_runs: (cronJob?.total_runs || 0) + 1,
      consecutive_failures: 0,
      status: "healthy",
      updated_at: new Date().toISOString(),
    })
    .eq("job_name", JOB_NAME);
}

async function markCronFailure(sb: ReturnType<typeof adminClient>, cronJob: { total_runs?: number; consecutive_failures?: number } | null, error: string) {
  const failures = (cronJob?.consecutive_failures || 0) + 1;
  await sb
    .from("cron_job_health")
    .update({
      last_failure_at: new Date().toISOString(),
      last_failure_error: error,
      total_runs: (cronJob?.total_runs || 0) + 1,
      consecutive_failures: failures,
      status: failures >= 3 ? "failed" : "degraded",
      updated_at: new Date().toISOString(),
    })
    .eq("job_name", JOB_NAME);
}

async function generateReport(
  sb: ReturnType<typeof adminClient>,
  wallet_id: string,
  period_start: string,
  period_end: string,
  created_by: string,
) {
  const { data: calculations } = await sb
    .from("commission_calculations")
    .select("*")
    .eq("wallet_id", wallet_id)
    .eq("status", "pending")
    .gte("calculated_at", period_start)
    .lte("calculated_at", period_end);

  if (!calculations?.length) {
    return { skipped: true as const, reason: "no_pending_calculations" };
  }

  const { data: existingReport } = await sb
    .from("commission_reports")
    .select("id")
    .eq("wallet_id", wallet_id)
    .eq("period_start", period_start)
    .eq("period_end", period_end)
    .maybeSingle();

  if (existingReport) {
    return { skipped: true as const, reason: "report_already_exists", report_id: existingReport.id };
  }

  const totalRecovered = calculations.reduce((s, c) => s + Number(c.recovered_value), 0);
  const totalCommission = calculations.reduce((s, c) => s + Number(c.commission_value), 0);
  const totalRepasse = calculations.reduce((s, c) => s + Number(c.creditor_repasse), 0);

  const { data: report, error: reportErr } = await sb
    .from("commission_reports")
    .insert({
      wallet_id,
      period_start,
      period_end,
      total_recovered: Math.round(totalRecovered * 100) / 100,
      total_commission: Math.round(totalCommission * 100) / 100,
      total_repasse: Math.round(totalRepasse * 100) / 100,
      cases_count: calculations.length,
      created_by,
    })
    .select("id")
    .single();

  if (reportErr) throw reportErr;

  const calcIds = calculations.map((c) => c.id);
  await sb
    .from("commission_calculations")
    .update({ status: "included_in_report", payment_report_id: report.id })
    .in("id", calcIds);

  return {
    skipped: false as const,
    report_id: report.id,
    total_recovered: totalRecovered,
    total_commission: totalCommission,
    total_repasse: totalRepasse,
    cases_count: calculations.length,
  };
}

Deno.serve(guardedHandler("monthly-commission-report", async (req) => {
  const authHeader = req.headers.get("Authorization");
  const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.replace("Bearer ", "") : null;
  if (!bearerToken) {
    return errorResponse("Unauthorized", 401);
  }

  const sb = adminClient();
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const body = await req.json().catch(() => ({}));
  const { wallet_id, period_start, period_end, idempotency_key } = body;
  const isManualRequest = Boolean(wallet_id && period_start && period_end);
  const isCronRequest = !isManualRequest && bearerToken === serviceRoleKey;

  if (!isManualRequest && !isCronRequest) {
    return errorResponse("Unauthorized", 401);
  }

  let userId: string | null = null;
  if (isManualRequest) {
    const anonClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader! } } }
    );

    const { data: claims, error: claimsErr } = await anonClient.auth.getClaims(bearerToken);
    if (claimsErr || !claims?.claims) {
      return errorResponse("Unauthorized", 401);
    }
    userId = claims.claims.sub;
  }

  // Idempotency
  if (isManualRequest && idempotency_key) {
    if (await isDuplicate(sb, idempotency_key, "monthly-commission-report")) {
      return duplicateResponse();
    }
  }

  const ctx = { functionName: "monthly-commission-report", entityId: wallet_id || JOB_NAME, extra: { period_start, period_end, mode: isCronRequest ? "cron" : "manual" } };
  logStart(ctx);
  const start = Date.now();
  const cronJob = isCronRequest ? await markCronRunning(sb) : null;

  try {
    if (isManualRequest) {
      const result = await generateReport(sb, wallet_id, period_start, period_end, userId!);
      logEnd(ctx, Date.now() - start, true);
      return result.skipped
        ? errorResponse("No pending calculations for this period", 404)
        : okResponse(result);
    }

    const today = new Date().toISOString().slice(0, 10);
    const { data: dueConfigs, error: configErr } = await sb
      .from("commission_configs")
      .select("id, wallet_id, created_by, payment_frequency, next_payment_date")
      .eq("active", true)
      .eq("payment_frequency", "monthly")
      .not("next_payment_date", "is", null)
      .lte("next_payment_date", today);

    if (configErr) throw configErr;

    const processed: Array<Record<string, unknown>> = [];
    for (const config of dueConfigs || []) {
      const { period_start, period_end } = getPreviousMonthRange(config.next_payment_date);
      const result = await generateReport(sb, config.wallet_id, period_start, period_end, config.created_by);
      await sb
        .from("commission_configs")
        .update({ next_payment_date: addMonths(config.next_payment_date, 1) })
        .eq("id", config.id);

      processed.push({
        wallet_id: config.wallet_id,
        due_date: config.next_payment_date,
        period_start,
        period_end,
        ...result,
      });
    }

    await markCronSuccess(sb, cronJob);
    logEnd(ctx, Date.now() - start, true);
    return okResponse({
      processed_wallets: processed.length,
      created_reports: processed.filter((item) => item.skipped === false).length,
      skipped_wallets: processed.filter((item) => item.skipped === true).length,
      items: processed,
    });
  } catch (e: any) {
    logError(ctx, e);
    logEnd(ctx, Date.now() - start, false);
    await auditError(sb, ctx, e);
    if (isCronRequest) {
      await markCronFailure(sb, cronJob, e.message);
      return okResponse({ ok: false, note: "internal_error_handled", error: e.message });
    }
    return errorResponse(e.message, 500);
  }
}));
