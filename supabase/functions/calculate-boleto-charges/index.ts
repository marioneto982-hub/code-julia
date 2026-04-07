import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  guardedHandler, adminClient,
  logStart, logEnd, logError,
  okResponse, errorResponse,
} from "../_shared/guardrails.ts";

// Legal maximums per CDC (Código de Defesa do Consumidor)
const CDC_MAX_MONTHLY_INTEREST = 0.01; // 1% a.m.
const CDC_MAX_LATE_FEE = 0.02; // 2%

Deno.serve(guardedHandler("calculate-boleto-charges", async (req) => {
  const { boleto_id, company_id, new_due_date } = await req.json();

  if (!boleto_id || !company_id) {
    return errorResponse("boleto_id and company_id are required");
  }

  const ctx = { functionName: "calculate-boleto-charges", entityId: boleto_id };
  logStart(ctx);
  const start = Date.now();

  try {
    const supabase = adminClient();

    const { data: boleto, error: bErr } = await supabase
      .from("boletos")
      .select("id, original_value, value, due_date, status")
      .eq("id", boleto_id)
      .single();

    if (bErr || !boleto) {
      return errorResponse("Boleto not found", 404);
    }

    const { data: config } = await supabase
      .from("interest_fee_config")
      .select("*")
      .eq("company_id", company_id)
      .single();

    const monthlyRate = Math.min(config?.monthly_interest_rate ?? CDC_MAX_MONTHLY_INTEREST, CDC_MAX_MONTHLY_INTEREST);
    const lateFeePercent = Math.min(config?.late_fee_percent ?? CDC_MAX_LATE_FEE, CDC_MAX_LATE_FEE);
    const dailyRate = monthlyRate / 30;
    const maxChargesPercent = config?.max_total_charges_percent ?? 20;

    const originalDueDate = new Date(boleto.due_date);
    const referenceDate = new_due_date ? new Date(new_due_date) : new Date();
    const daysOverdue = Math.max(0, Math.floor((referenceDate.getTime() - originalDueDate.getTime()) / (1000 * 60 * 60 * 24)));

    if (daysOverdue <= 0) {
      logEnd(ctx, Date.now() - start, true);
      return okResponse({
        original_value: boleto.original_value,
        days_overdue: 0,
        late_fee: 0,
        late_fee_percent: lateFeePercent * 100,
        interest: 0,
        interest_rate_daily: dailyRate * 100,
        interest_rate_monthly: monthlyRate * 100,
        total_charges: 0,
        new_total_value: boleto.original_value,
        legal_limit_warning: false,
        calculation_method: config?.interest_calculation_method ?? "simple",
      });
    }

    const baseValue = boleto.original_value;
    const lateFee = Number((baseValue * lateFeePercent).toFixed(2));
    const interest = Number((baseValue * dailyRate * daysOverdue).toFixed(2));

    let totalCharges = lateFee + interest;
    const maxCharges = Number((baseValue * (maxChargesPercent / 100)).toFixed(2));
    const legalLimitWarning = totalCharges >= maxCharges * 0.9;
    if (totalCharges > maxCharges) {
      totalCharges = maxCharges;
    }

    const newTotalValue = Number((baseValue + totalCharges).toFixed(2));

    logEnd(ctx, Date.now() - start, true);
    return okResponse({
      original_value: baseValue,
      days_overdue: daysOverdue,
      late_fee: lateFee,
      late_fee_percent: lateFeePercent * 100,
      interest: interest,
      interest_rate_daily: Number((dailyRate * 100).toFixed(5)),
      interest_rate_monthly: monthlyRate * 100,
      total_charges: totalCharges,
      new_total_value: newTotalValue,
      legal_limit_warning: legalLimitWarning,
      max_charges_cap: maxCharges,
      calculation_method: config?.interest_calculation_method ?? "simple",
      legal_basis: "Art. 52 CDC - Juros máx 1% a.m., multa máx 2%",
    });
  } catch (e: any) {
    logError(ctx, e);
    logEnd(ctx, Date.now() - start, false);
    return okResponse({ ok: false, note: "internal_error_handled", error: e.message });
  }
}));
