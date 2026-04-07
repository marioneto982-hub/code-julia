import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sb = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

  const tenant_id = "00000000-0000-0000-0000-000000000001";
  const debtorId = "e22b7700-19d9-4f8e-b095-fb77a6b9d321";
  const caseId = "5592d308-431b-459b-b804-0a1f6424f740";

  const body = await req.json().catch(() => ({}));

  if (body.action === "reset_mario") {
    // Delete all sessions and actions for this case
    const { data: allSessions } = await sb.from("ai_sessions").select("id,case_id,status,total_turns,created_at").limit(20);
    const { data: sessions, error: fetchErr } = await sb.from("ai_sessions").select("id,status,total_turns,created_at").eq("case_id", caseId);
    const sessionIds = (sessions || []).map((s: any) => s.id);
    let delActionsErr, delClassErr, delConvErr, delSessionErr;
    if (sessionIds.length > 0) {
      // Order matters: classifications → actions → sessions
      const r2 = await sb.from("ai_message_classifications").delete().in("session_id", sessionIds);
      delClassErr = r2.error?.message;
      const r1 = await sb.from("ai_agent_actions").delete().in("session_id", sessionIds);
      delActionsErr = r1.error?.message;
      const r3 = await sb.from("conversation_sessions").delete().eq("debtor_id", debtorId);
      delConvErr = r3.error?.message;
      const r4 = await sb.from("ai_sessions").delete().in("id", sessionIds);
      delSessionErr = r4.error?.message;
    }
    return new Response(JSON.stringify({ reset: "ok", allSessions, sessions, sessionIds, fetchErr: fetchErr?.message, delActionsErr, delClassErr, delConvErr, delSessionErr }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const { error: de } = await sb.from("debtors").upsert({
    id: debtorId, tenant_id, name: "Mario Dias Borges Neto",
    document_number: "05013897173", document_type: "cpf",
    phone_primary: "+5564999955136",
  }, { onConflict: "id" });

  const { error: ce } = await sb.from("collection_cases").upsert({
    id: caseId, tenant_id, debtor_id: debtorId,
    total_debt: 1500.00, stage: "em_negociacao",
  }, { onConflict: "id" });

  const { data: ccRow, error: cce } = await sb.from("collection_cases").select("*").eq("id", caseId).single();

  return new Response(JSON.stringify({ de: de?.message, ce: ce?.message, ccRow, cce: cce?.message }), {
    headers: { "Content-Type": "application/json" },
  });
});
