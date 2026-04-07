import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("portal-authenticate", async (req) => {
  const supabase = adminClient();

  const { cpf_cnpj, verification_data } = await req.json();
  const ip = req.headers.get("x-forwarded-for") || req.headers.get("cf-connecting-ip") || "unknown";
  const userAgent = req.headers.get("user-agent") || "unknown";

  if (!cpf_cnpj || !verification_data) {
    return errorResponse("CPF/CNPJ e dado de verificação são obrigatórios", 400);
  }

  // Rate limiting
  const fiveMinAgo = new Date(Date.now() - 5 * 60000).toISOString();
  const { count: recentAttempts } = await supabase
    .from("debtor_portal_sessions")
    .select("id", { count: "exact", head: true })
    .eq("ip_address", ip)
    .gte("created_at", fiveMinAgo);

  if ((recentAttempts || 0) >= 5) {
    return errorResponse("Muitas tentativas. Aguarde alguns minutos.", 429);
  }

  const cleanDoc = cpf_cnpj.replace(/[^\d]/g, "");

  const { data: restrictions } = await supabase
    .from("debtor_restrictions")
    .select("restriction_type")
    .eq("cpf_cnpj", cleanDoc)
    .eq("active", true)
    .in("restriction_type", ["deceased"]);

  if (restrictions?.length) {
    return errorResponse("Não encontramos dados com essas informações.", 404);
  }

  const { data: debtor } = await supabase
    .from("debtors")
    .select("id, name, document_number, birth_date")
    .eq("document_number", cleanDoc)
    .maybeSingle();

  if (!debtor) {
    return errorResponse("Não encontramos dados com essas informações.", 404);
  }

  if (!debtor.birth_date) {
    // birth_date ausente no cadastro — exigir verificação não é possível, negar acesso
    console.warn(`[portal-authenticate] Debtor ${debtor.id} has no birth_date — blocking access`);
    return errorResponse("Verificação indisponível. Entre em contato com o escritório.", 403);
  }
  if (debtor.birth_date !== verification_data) {
    return errorResponse("Não encontramos dados com essas informações.", 404);
  }

  const sessionToken = crypto.randomUUID() + "-" + crypto.randomUUID();
  const expiresAt = new Date(Date.now() + 30 * 60000);

  const { error: sessionError } = await supabase.from("debtor_portal_sessions").insert({
    debtor_id: debtor.id,
    session_token: sessionToken,
    ip_address: ip,
    user_agent: userAgent,
    expires_at: expiresAt.toISOString(),
  });
  if (sessionError) {
    console.error("[portal-authenticate] Session insert failed:", sessionError.message);
    return errorResponse("Erro ao criar sessão. Tente novamente.", 500);
  }

  const maskedName = debtor.name
    .split(" ")
    .map((w: string) => w.length <= 2 ? w : w.substring(0, 2) + "*".repeat(Math.max(1, w.length - 3)) + w.slice(-1))
    .join(" ");

  await supabase.from("audit_logs").insert({
    entity_type: "debtor_portal",
    entity_id: debtor.id,
    action: "portal.login",
    action_description: "Debtor accessed portal",
    actor_type: "debtor",
    source: "portal",
    criticality: "low",
    ip_address: ip,
  });

  return okResponse({
    session_token: sessionToken,
    expires_at: expiresAt.toISOString(),
    debtor: { masked_name: maskedName, id: debtor.id },
  });
}));
