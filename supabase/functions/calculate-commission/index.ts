import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  guardedHandler, adminClient, corsHeaders,
  logStart, logEnd, logError, auditError,
  isDuplicate, duplicateResponse, okResponse, errorResponse,
} from "../_shared/guardrails.ts";

interface Tier {
  min: number;
  max: number | null;
  percent: number;
}

function calculateTieredCommission(value: number, tiers: Tier[]): { percent: number; commission: number } {
  const sorted = [...tiers].sort((a, b) => a.min - b.min);
  for (const tier of sorted) {
    if (value >= tier.min && (tier.max === null || value < tier.max)) {
      const commission = value * (tier.percent / 100);
      return { percent: tier.percent, commission: Math.round(commission * 100) / 100 };
    }
  }
  const lastTier = sorted[sorted.length - 1];
  const commission = value * ((lastTier?.percent || 0) / 100);
  return { percent: lastTier?.percent || 0, commission: Math.round(commission * 100) / 100 };
}

Deno.serve(guardedHandler("calculate-commission", async (req) => {
  const sb = adminClient();
  const body = await req.json();
  const { case_id, wallet_id, recovered_value, recovered_event_type, recovered_event_id, idempotency_key } = body;

  if (!case_id || !wallet_id || !recovered_value || !recovered_event_type || !recovered_event_id) {
    return errorResponse("Missing required fields: case_id, wallet_id, recovered_value, recovered_event_type, recovered_event_id");
  }

  // Idempotency — financial operation
  if (idempotency_key) {
    if (await isDuplicate(sb, idempotency_key, "calculate-commission")) {
      return duplicateResponse();
    }
  }

  const ctx = { functionName: "calculate-commission", entityId: case_id, extra: { wallet_id, recovered_value } };
  logStart(ctx);
  const start = Date.now();

  try {
    const { data: config } = await sb
      .from("commission_configs")
      .select("*")
      .eq("wallet_id", wallet_id)
      .eq("active", true)
      .maybeSingle();

    if (!config) {
      logEnd(ctx, Date.now() - start, true);
      return okResponse({ skipped: true, reason: "no_commission_config" });
    }

    let commissionPercent: number;
    let commissionValue: number;

    switch (config.commission_type) {
      case "fixed_percent":
        commissionPercent = config.base_commission_percent || 0;
        commissionValue = Math.round(recovered_value * (commissionPercent / 100) * 100) / 100;
        break;
      case "tiered_percent":
        const result = calculateTieredCommission(recovered_value, config.tiers as Tier[] || []);
        commissionPercent = result.percent;
        commissionValue = result.commission;
        break;
      case "fixed_value_per_case":
        commissionPercent = 0;
        commissionValue = config.fixed_value_per_case || 0;
        break;
      default:
        return errorResponse("Unknown commission type");
    }

    const creditorRepasse = Math.round((recovered_value - commissionValue) * 100) / 100;

    const { data, error } = await sb
      .from("commission_calculations")
      .insert({
        case_id,
        wallet_id,
        config_id: config.id,
        recovered_event_type,
        recovered_event_id,
        recovered_value,
        commission_percent: commissionPercent,
        commission_value: commissionValue,
        creditor_repasse: creditorRepasse,
        calculated_at: new Date().toISOString(),
      })
      .select("id")
      .single();

    if (error) throw error;

    logEnd(ctx, Date.now() - start, true);
    return okResponse({
      calculation_id: data.id,
      commission_value: commissionValue,
      creditor_repasse: creditorRepasse,
      commission_percent: commissionPercent,
    });
  } catch (e: any) {
    logError(ctx, e);
    logEnd(ctx, Date.now() - start, false);
    await auditError(sb, ctx, e);
    return okResponse({ ok: false, note: "internal_error_handled", error: e.message });
  }
}));
