import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function createMockCall(from: string, to: string) {
  const callSid = "mock_call_" + crypto.randomUUID().slice(0, 12);
  const outcomes = ["completed", "no_answer", "busy", "voicemail"];
  const weights = [0.7, 0.15, 0.1, 0.05];
  const rand = Math.random();
  let cumulative = 0;
  let outcome = "completed";
  for (let i = 0; i < outcomes.length; i++) {
    cumulative += weights[i];
    if (rand <= cumulative) { outcome = outcomes[i]; break; }
  }
  return {
    callSid, status: "ringing", simulatedOutcome: outcome,
    duration: outcome === "completed" ? Math.floor(30 + Math.random() * 150) : 0,
  };
}

function selectCallerID(
  toNumber: string,
  pool: Array<{ id: string; ddd: string; phone_number: string; last_used_at: string | null }>,
  defaultNumber: string | null
): { number: string; poolId: string | null } {
  const cleaned = toNumber.replace(/\D/g, "");
  let ddd = "";
  if (cleaned.startsWith("55") && cleaned.length >= 4) ddd = cleaned.slice(2, 4);
  else if (cleaned.length >= 2) ddd = cleaned.slice(0, 2);

  if (ddd && pool.length > 0) {
    const matching = pool.filter((p) => p.ddd === ddd).sort((a, b) => {
      if (!a.last_used_at) return -1;
      if (!b.last_used_at) return 1;
      return new Date(a.last_used_at).getTime() - new Date(b.last_used_at).getTime();
    });
    if (matching.length > 0) return { number: matching[0].phone_number, poolId: matching[0].id };
  }
  return { number: defaultNumber || "+5511999999999", poolId: null };
}

Deno.serve(guardedHandler("initiate-call", async (req) => {
  const supabase = adminClient();

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("Missing authorization", 401);

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: authErr } = await userClient.auth.getClaims(token);
  if (authErr || !claimsData?.claims) return errorResponse("Unauthorized", 401);
  const userId = claimsData.claims.sub;

  const { caseId, toNumber, fromNumber } = await req.json();
  if (!caseId || !toNumber) return errorResponse("caseId and toNumber required", 400);

  const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("user_id", userId).single();
  if (!profile?.tenant_id) return errorResponse("No tenant", 403);
  const tenantId = profile.tenant_id;

  const { data: config } = await supabase.from("voip_configs").select("*").eq("tenant_id", tenantId).single();
  if (!config?.active) return errorResponse("VoIP not active", 400);

  if (config.respect_contact_window) {
    const hour = new Date().getHours();
    if (hour < 8 || hour >= 20) return errorResponse("Chamadas não permitidas fora do horário 08:00-20:00", 403);
  }

  const { data: caseData } = await supabase
    .from("collection_cases")
    .select("id, debtor_id, debtor_name, portfolio_id")
    .eq("id", caseId).eq("tenant_id", tenantId).is("deleted_at", null).single();
  if (!caseData) return errorResponse("Case not found", 404);

  const { data: restrictions } = await supabase
    .from("debtor_restrictions")
    .select("id, restriction_type")
    .eq("debtor_id", caseData.debtor_id).eq("active", true)
    .in("restriction_type", ["do_not_contact", "deceased", "legal_block"]);

  if (restrictions && restrictions.length > 0) {
    return errorResponse("debtor_restricted", 403);
  }

  let selectedFrom = fromNumber;
  let poolId: string | null = null;
  if (!selectedFrom && config.caller_id_strategy !== "fixed") {
    const { data: pool } = await supabase
      .from("caller_id_pool").select("id, ddd, phone_number, last_used_at")
      .eq("tenant_id", tenantId).eq("active", true);
    const result = selectCallerID(toNumber, pool || [], config.default_from_number);
    selectedFrom = result.number;
    poolId = result.poolId;
  }
  if (!selectedFrom) selectedFrom = config.default_from_number || "+5511999999999";

  const provider = Deno.env.get("APP_ENV") === "staging" ? "mock" : config.provider;
  const callResult = createMockCall(selectedFrom, toNumber);

  const { data: callRecord, error: insertErr } = await supabase.from("case_calls").insert({
    call_sid: callResult.callSid, case_id: caseId, debtor_id: caseData.debtor_id,
    operator_id: userId, from_number: selectedFrom, to_number: toNumber,
    call_status: "ringing", direction: "outbound", provider, tenant_id: tenantId,
    started_at: new Date().toISOString(),
  }).select("id").single();
  if (insertErr) throw insertErr;

  if (poolId) {
    await supabase.from("caller_id_pool").update({ last_used_at: new Date().toISOString(), calls_count: 1 }).eq("id", poolId);
  }

  await supabase.from("audit_logs").insert({
    tenant_id: tenantId, entity_type: "call", entity_id: callRecord.id,
    action: "call.initiated", action_description: `Call initiated to case ${caseId}`,
    actor_type: "human", user_id: userId, source: "initiate-call", criticality: "medium",
  });

  return okResponse({
    callId: callRecord.id, callSid: callResult.callSid, status: "ringing",
    fromNumber: selectedFrom, provider,
  });
}));
