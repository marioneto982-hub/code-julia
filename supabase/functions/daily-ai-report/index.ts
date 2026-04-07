import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

serve(guardedHandler("daily-ai-report", async () => {
  const supabase = adminClient();
  const today = new Date().toISOString().split("T")[0];
  const todayStart = `${today}T00:00:00.000Z`;
  const todayEnd = `${today}T23:59:59.999Z`;

  const { data: configs } = await supabase
    .from("ai_agent_config")
    .select("tenant_id")
    .eq("status", "active");

  const reports: any[] = [];

  for (const cfg of (configs || [])) {
    const tid = cfg.tenant_id;

    const { count: sessionsStarted } = await supabase
      .from("ai_sessions")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tid)
      .gte("started_at", todayStart)
      .lte("started_at", todayEnd);

    const { count: escalated } = await supabase
      .from("ai_sessions")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tid)
      .eq("status", "handed_off")
      .gte("started_at", todayStart)
      .lte("started_at", todayEnd);

    const { count: promisesCreated } = await supabase
      .from("case_promises")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tid)
      .eq("source", "ai_agent")
      .gte("created_at", todayStart)
      .lte("created_at", todayEnd);

    const { data: paidBoletos } = await supabase
      .from("boletos")
      .select("paid_value")
      .eq("tenant_id", tid)
      .eq("status", "paid")
      .gte("paid_at", todayStart)
      .lte("paid_at", todayEnd);

    const totalRecovered = (paidBoletos || []).reduce((sum: number, b: any) => sum + (b.paid_value || 0), 0);

    const { count: msgsSent } = await supabase
      .from("case_interactions")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tid)
      .eq("emitter_type", "ai")
      .gte("created_at", todayStart)
      .lte("created_at", todayEnd);

    const { count: msgsReceived } = await supabase
      .from("case_interactions")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tid)
      .eq("emitter_type", "debtor")
      .gte("created_at", todayStart)
      .lte("created_at", todayEnd);

    const { data: topIntents } = await supabase
      .from("ai_message_classifications")
      .select("intent")
      .eq("tenant_id", tid)
      .gte("created_at", todayStart)
      .lte("created_at", todayEnd)
      .limit(200);

    const intentCounts: Record<string, number> = {};
    for (const t of (topIntents || [])) {
      intentCounts[t.intent || "unknown"] = (intentCounts[t.intent || "unknown"] || 0) + 1;
    }

    const responseRate = (msgsReceived || 0) > 0 && (msgsSent || 0) > 0
      ? Math.round(((msgsSent || 0) / (msgsReceived || 0)) * 100)
      : 0;

    const report = {
      tenant_id: tid,
      date: today,
      sessions_started: sessionsStarted || 0,
      escalated: escalated || 0,
      promises_created: promisesCreated || 0,
      total_recovered: totalRecovered,
      messages_sent: msgsSent || 0,
      messages_received: msgsReceived || 0,
      response_rate: responseRate,
      top_intents: intentCounts,
    };

    await supabase.from("daily_ai_reports").insert(report);
    reports.push(report);
  }

  return okResponse({ ok: true, reports_generated: reports.length, reports });
}));
