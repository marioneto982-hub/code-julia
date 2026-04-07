import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

const REQUIRES_JUSTIFICATION = ["high_value_case", "difficult_history"];
const REQUIRES_APPROVAL = [
  "debt_denial", "value_contestation", "legal_mention",
  "strong_irritation", "out_of_policy_request",
];

async function getUserFromAuth(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!anonKey) return null;

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const token = authHeader.replace("Bearer ", "");
  const { data, error } = await sb.auth.getClaims(token);
  if (error || !data?.claims) return null;
  return { id: data.claims.sub as string };
}

Deno.serve(guardedHandler("reactivate-ai-session", async (req) => {
  const authUser = await getUserFromAuth(req);
  if (!authUser) return errorResponse("Unauthorized", 401);

  const supabase = adminClient();

  const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("user_id", authUser.id).single();
  if (!profile?.tenant_id) return errorResponse("No tenant", 403);

  const { session_id, reason, justification } = await req.json();
  if (!session_id) return errorResponse("session_id required");

  const { data: session, error: sErr } = await supabase
    .from("ai_sessions")
    .select("*")
    .eq("id", session_id)
    .eq("tenant_id", profile.tenant_id)
    .single();
  if (sErr || !session) return errorResponse("Session not found", 404);

  if (session.reactivation_blocked) {
    return errorResponse("Reactivation permanently blocked for this session");
  }

  if ((session.reactivation_count || 0) >= 2) {
    await supabase.from("ai_sessions")
      .update({ reactivation_blocked: true })
      .eq("id", session_id);
    return errorResponse("Maximum reactivations (2) reached. Session escalated permanently.");
  }

  const handoffTrigger = reason || "unknown";

  if (REQUIRES_APPROVAL.includes(handoffTrigger)) {
    if (!justification) return errorResponse("Justification required for this handoff type");
    return okResponse({
      success: false,
      status: "approval_required",
      message: "Reativação requer aprovação de supervisor para este tipo de handoff",
    });
  }

  if (REQUIRES_JUSTIFICATION.includes(handoffTrigger) && !justification) {
    return errorResponse("Justification required for this handoff type");
  }

  await supabase.from("ai_sessions").update({
    status: "active",
    reactivation_count: (session.reactivation_count || 0) + 1,
    last_reactivation_reason: justification || reason || "operator_decision",
    last_reactivation_at: new Date().toISOString(),
    ended_at: null,
  }).eq("id", session_id);

  await supabase.from("audit_logs").insert({
    tenant_id: profile.tenant_id, entity_type: "ai_session", entity_id: session_id,
    action: "ai.session_reactivated",
    action_description: `AI session reactivated (${(session.reactivation_count || 0) + 1}/2). Trigger: ${handoffTrigger}`,
    user_id: authUser.id, actor_type: "human", source: "web_app",
    criticality: REQUIRES_JUSTIFICATION.includes(handoffTrigger) ? "high" : "medium",
    occurred_at: new Date().toISOString(),
  });

  return okResponse({
    success: true,
    reactivation_count: (session.reactivation_count || 0) + 1,
    remaining: 2 - ((session.reactivation_count || 0) + 1),
  });
}));
