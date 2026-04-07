import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("create-notification", async (req) => {
  const supabase = adminClient();
  const { recipient_id, notification_type, title, body, priority, action_url, reference_type, reference_id, company_id } = await req.json();

  if (!recipient_id || !notification_type || !title || !body || !company_id) {
    return errorResponse("Missing required fields", 400);
  }

  const { data: prefs } = await supabase.from("notification_preferences").select("preferences").eq("user_id", recipient_id).maybeSingle();
  const typePrefs = prefs?.preferences?.[notification_type];
  if (typePrefs && typePrefs.in_app === false) {
    return okResponse({ skipped: true, reason: "disabled_by_preference" });
  }

  const { data, error } = await supabase.from("notifications").insert({
    recipient_id, notification_type, title, body, priority: priority || "medium",
    action_url, reference_type, reference_id, company_id,
  }).select("id").single();

  if (error) throw error;
  return okResponse({ notification_id: data.id });
}));
