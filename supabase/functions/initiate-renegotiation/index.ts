import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(guardedHandler("initiate-renegotiation", async (req) => {
  const supabase = adminClient();

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("Unauthorized", 401);

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: authErr } = await userClient.auth.getClaims(token);
  if (authErr || !claimsData?.claims) return errorResponse("Unauthorized", 401);
  const userId = claimsData.claims.sub;

  const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("user_id", userId).single();
  if (!profile?.tenant_id) return errorResponse("No tenant", 403);
  const tenant_id = profile.tenant_id;

  const { agreement_id, base_type, custom_value, reason } = await req.json();
  if (!agreement_id) return errorResponse("agreement_id required", 400);

  const { data: agreement, error: agErr } = await supabase
    .from("negotiation_agreements").select("*").eq("id", agreement_id).eq("tenant_id", tenant_id).single();
  if (agErr || !agreement) return errorResponse("Agreement not found", 404);
  if (agreement.status !== "broken") return errorResponse("Only broken agreements can be renegotiated", 400);

  const { data: installments } = await supabase
    .from("neg_installments").select("*").eq("agreement_id", agreement_id).order("installment_number");

  const paidInstallments = (installments || []).filter(i => i.status === "paid");
  const unpaidInstallments = (installments || []).filter(i => i.status !== "paid" && i.status !== "cancelled");
  const amountPaid = paidInstallments.reduce((s, i) => s + (i.paid_value || i.value), 0);
  const residualBalance = unpaidInstallments.reduce((s, i) => s + i.value, 0);

  let baseValue: number;
  if (base_type === "residual") baseValue = residualBalance;
  else if (base_type === "original") baseValue = agreement.original_debt_value;
  else if (base_type === "custom" && custom_value) baseValue = custom_value;
  else baseValue = residualBalance;

  for (const inst of unpaidInstallments) {
    await supabase.from("neg_installments").update({ status: "renegotiated" }).eq("id", inst.id);
  }

  await supabase.from("negotiation_trails")
    .update({ status: "renegotiating", last_activity_at: new Date().toISOString() })
    .eq("id", agreement.trail_id);

  await supabase.from("negotiation_events").insert({
    tenant_id, trail_id: agreement.trail_id, event_type: "collection_reopened",
    description: `Renegociação iniciada. Base: R$ ${baseValue.toFixed(2)}. Já pago: R$ ${amountPaid.toFixed(2)}. Motivo: ${reason || "Quebra de acordo"}`,
    performer_type: "human", performed_by: userId,
    metadata: { agreement_id, base_type, base_value: baseValue, amount_paid: amountPaid },
  });

  await supabase.from("audit_logs").insert({
    tenant_id, entity_type: "agreement", entity_id: agreement_id,
    action: "neg.renegotiation_initiated",
    action_description: `Renegociação do acordo ${agreement.agreement_number}. Saldo residual: R$ ${residualBalance.toFixed(2)}`,
    user_id: userId, actor_type: "human", source: "web_app",
    criticality: "high", occurred_at: new Date().toISOString(),
  });

  return okResponse({
    success: true,
    renegotiation: {
      original_agreement_id: agreement_id,
      original_value: agreement.original_debt_value,
      agreed_value: agreement.agreed_total_value,
      amount_paid: amountPaid, residual_balance: residualBalance,
      base_value: baseValue, trail_id: agreement.trail_id, case_id: agreement.case_id,
    },
  });
}));
