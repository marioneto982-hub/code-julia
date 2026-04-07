import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  guardedHandler, adminClient, corsHeaders,
  logStart, logEnd, logError, auditError,
  isDuplicate, duplicateResponse, okResponse, errorResponse,
} from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("monthly-commission-report", async (req) => {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return errorResponse("Unauthorized", 401);
  }

  const sb = adminClient();

  const anonClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } }
  );

  const { data: claims, error: claimsErr } = await anonClient.auth.getClaims(authHeader.replace("Bearer ", ""));
  if (claimsErr || !claims?.claims) {
    return errorResponse("Unauthorized", 401);
  }
  const userId = claims.claims.sub;

  const body = await req.json();
  const { wallet_id, period_start, period_end, idempotency_key } = body;
  if (!wallet_id || !period_start || !period_end) {
    return errorResponse("Missing fields: wallet_id, period_start, period_end");
  }

  // Idempotency
  if (idempotency_key) {
    if (await isDuplicate(sb, idempotency_key, "monthly-commission-report")) {
      return duplicateResponse();
    }
  }

  const ctx = { functionName: "monthly-commission-report", entityId: wallet_id, extra: { period_start, period_end } };
  logStart(ctx);
  const start = Date.now();

  try {
    const { data: calculations } = await sb
      .from("commission_calculations")
      .select("*")
      .eq("wallet_id", wallet_id)
      .eq("status", "pending")
      .gte("calculated_at", period_start)
      .lte("calculated_at", period_end);

    if (!calculations?.length) {
      logEnd(ctx, Date.now() - start, true);
      return errorResponse("No pending calculations for this period", 404);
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
        created_by: userId,
      })
      .select("id")
      .single();

    if (reportErr) throw reportErr;

    const calcIds = calculations.map(c => c.id);
    await sb
      .from("commission_calculations")
      .update({ status: "included_in_report", payment_report_id: report.id })
      .in("id", calcIds);

    logEnd(ctx, Date.now() - start, true);
    return okResponse({
      report_id: report.id,
      total_recovered: totalRecovered,
      total_commission: totalCommission,
      total_repasse: totalRepasse,
      cases_count: calculations.length,
    });
  } catch (e: any) {
    logError(ctx, e);
    logEnd(ctx, Date.now() - start, false);
    await auditError(sb, ctx, e);
    return okResponse({ ok: false, note: "internal_error_handled", error: e.message });
  }
}));
