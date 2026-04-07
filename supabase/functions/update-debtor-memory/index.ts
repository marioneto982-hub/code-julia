import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("update-debtor-memory", async (req) => {
  const supabase = adminClient();
  const { session_id, debtor_id, tenant_id } = await req.json();

  if (!session_id || !debtor_id || !tenant_id) {
    return errorResponse("session_id, debtor_id, tenant_id required");
  }

  // Validate tenant ownership of session
  const { data: sessionCheck } = await supabase
    .from("ai_sessions")
    .select("id")
    .eq("id", session_id)
    .eq("tenant_id", tenant_id)
    .maybeSingle();
  if (!sessionCheck) return errorResponse("Session not found or tenant mismatch", 403);

  // Get session actions
  const { data: actions } = await supabase
    .from("ai_agent_actions")
    .select("*")
    .eq("session_id", session_id)
    .order("turn_number", { ascending: true });

  // Get session info
  const { data: session } = await supabase
    .from("ai_sessions")
    .select("*")
    .eq("id", session_id)
    .single();

  // Get existing memory
  const { data: existingMemory } = await supabase
    .from("ai_debtor_memory")
    .select("*")
    .eq("debtor_id", debtor_id)
    .eq("tenant_id", tenant_id)
    .single();

  const totalTurns = actions?.length || 0;
  const handoffTriggered = session?.handoff_triggered || false;
  const finalConfidence = session?.final_confidence_score || 0;

  // Analyze offers
  const { data: offers } = await supabase
    .from("ai_offer_history")
    .select("*")
    .eq("session_id", session_id);

  const acceptedOffers = offers?.filter((o: any) => o.debtor_response === "accepted") || [];
  const rejectedOffers = offers?.filter((o: any) => o.debtor_response === "rejected") || [];

  // Determine negotiation style
  let negotiationStyle = existingMemory?.negotiation_style || "unknown";
  if (handoffTriggered) {
    negotiationStyle = "resistant";
  } else if (acceptedOffers.length > 0) {
    negotiationStyle = "cooperative";
  } else if (rejectedOffers.length >= 3) {
    negotiationStyle = "resistant";
  } else if (totalTurns > 0 && rejectedOffers.length === 0 && acceptedOffers.length === 0) {
    negotiationStyle = "evasive";
  }

  // Tone analysis
  const { data: classifications } = await supabase
    .from("ai_message_classifications")
    .select("sentiment, intent")
    .eq("session_id", session_id);

  const hostileCount = classifications?.filter((c: any) => c.sentiment === "hostile").length || 0;
  if (hostileCount >= 2) negotiationStyle = "hostile";

  // Build key facts
  const existingFacts: string[] = Array.isArray(existingMemory?.key_facts) ? existingMemory.key_facts : [];
  const newFacts: string[] = [];

  if (acceptedOffers.length > 0) {
    const bestDiscount = Math.max(...acceptedOffers.map((o: any) => o.discount_percent || 0));
    newFacts.push(`Aceitou oferta com ${bestDiscount}% de desconto em ${new Date().toLocaleDateString("pt-BR")}`);
  }
  if (rejectedOffers.length > 0) {
    newFacts.push(`Rejeitou ${rejectedOffers.length} oferta(s) na sessão de ${new Date().toLocaleDateString("pt-BR")}`);
  }
  if (handoffTriggered) {
    newFacts.push(`Handoff para humano em ${new Date().toLocaleDateString("pt-BR")}: confiança ${finalConfidence}%`);
  }

  const allFacts = [...existingFacts, ...newFacts].slice(-20);

  let bestOfferPercent = existingMemory?.best_offer_accepted_percent || null;
  if (acceptedOffers.length > 0) {
    const sessionBest = Math.max(...acceptedOffers.map((o: any) => o.discount_percent || 0));
    if (!bestOfferPercent || sessionBest > bestOfferPercent) {
      bestOfferPercent = sessionBest;
    }
  }

  const summary = `Sessão ${new Date().toLocaleDateString("pt-BR")}: ${totalTurns} turnos, ${acceptedOffers.length} ofertas aceitas, ${rejectedOffers.length} rejeitadas${handoffTriggered ? ", handoff para humano" : ""}.`;

  const { count: promisesKept } = await supabase
    .from("case_promises")
    .select("id", { count: "exact", head: true })
    .eq("debtor_id", debtor_id)
    .eq("status", "fulfilled");

  const { count: promisesBroken } = await supabase
    .from("case_promises")
    .select("id", { count: "exact", head: true })
    .eq("debtor_id", debtor_id)
    .eq("status", "broken");

  const memoryData = {
    debtor_id,
    tenant_id,
    behavioral_profile: existingMemory?.behavioral_profile
      ? `${existingMemory.behavioral_profile} | Atualizado: ${summary}`
      : `Perfil inicial baseado em sessão de ${new Date().toLocaleDateString("pt-BR")}: ${negotiationStyle}.`,
    key_facts: allFacts,
    negotiation_style: negotiationStyle,
    best_offer_accepted_percent: bestOfferPercent,
    promises_kept_count: promisesKept || 0,
    promises_broken_count: promisesBroken || 0,
    total_sessions: (existingMemory?.total_sessions || 0) + 1,
    last_session_id: session_id,
    last_session_summary: summary,
    last_updated_at: new Date().toISOString(),
    preferred_channel: existingMemory?.preferred_channel || session?.channel || null,
  };

  if (existingMemory) {
    await supabase.from("ai_debtor_memory").update(memoryData).eq("id", existingMemory.id);
  } else {
    await supabase.from("ai_debtor_memory").insert(memoryData);
  }

  return okResponse({ success: true, negotiation_style: negotiationStyle, total_sessions: memoryData.total_sessions });
}));
