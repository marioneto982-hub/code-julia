import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("check-channel-optout", async (req) => {
  const { debtor_id, channel, company_id } = await req.json();

  if (!debtor_id || !channel || !company_id) {
    return errorResponse("debtor_id, channel, and company_id are required", 400);
  }

  const supabase = adminClient();

  const { data: optouts, error } = await supabase
    .from("debtor_channel_optouts")
    .select("id, channel, opted_out_at, opted_out_reason, opted_out_via")
    .eq("debtor_id", debtor_id).eq("company_id", company_id).eq("active", true)
    .in("channel", [channel, "all"]);

  if (error) throw error;

  const isBlocked = (optouts || []).length > 0;

  if (isBlocked) {
    await supabase.from("audit_logs").insert({
      entity_type: "debtor", entity_id: debtor_id,
      action: "comm.channel_optout_blocked",
      action_description: `Message blocked: debtor opted out of ${channel}`,
      actor_type: "system", source: "check-channel-optout", criticality: "medium",
    });
  }

  return okResponse({ is_blocked: isBlocked, optouts: optouts || [], channel_requested: channel });
}));
