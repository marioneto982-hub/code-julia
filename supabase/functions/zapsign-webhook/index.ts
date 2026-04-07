import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse, isDuplicate } from "../_shared/guardrails.ts";

serve(guardedHandler("zapsign-webhook", async (req) => {
  const sb = adminClient();

  // ─── Auth obrigatória ───
  const receivedToken = req.headers.get("x-zapsign-token") || "";
  const expectedToken = Deno.env.get("ZAPSIGN_WEBHOOK_TOKEN");
  if (!expectedToken) {
    console.error(JSON.stringify({ origin: "zapsign-webhook", error: "ZAPSIGN_WEBHOOK_TOKEN_NOT_CONFIGURED" }));
    return okResponse({ ok: false, error: "webhook_token_not_configured" });
  }
  if (!receivedToken.includes(expectedToken)) {
    return okResponse({ ok: false, error: "unauthorized" });
  }

  const body = await req.json();
  const event = body.event_name || body.type;
  const docToken = body.doc?.token || body.token;

  if (!docToken) {
    return okResponse({ received: true });
  }

  // ─── Idempotência ───
  const idempKey = `zapsign-wh-${docToken}-${event}`;
  if (await isDuplicate(sb, idempKey, "zapsign-webhook")) {
    return okResponse({ skipped: true, reason: "duplicate" });
  }

  // ─── Buscar acordo ───
  const { data: agreement } = await sb.from("signed_agreements")
    .select("*, debtors:devedor_id(id, name, phone_primary, email)")
    .eq("zapsign_doc_token", docToken).single();

  if (!agreement) {
    console.log(`Agreement not found for doc token: ${docToken}`);
    return okResponse({ received: true });
  }

  const debtor = agreement.debtors as any;
  const nome = debtor?.name || "Senhor(a)";
  const phone = debtor?.phone_primary;

  if (event === "doc_signed" || event === "DOC_SIGNED") {
    // Todas as partes assinaram
    const signedUrl = body.doc?.signed_file?.url || body.signed_file_url || null;

    await sb.from("signed_agreements").update({
      status: "assinado",
      assinado_em: new Date().toISOString(),
      conteudo_pdf_assinado_url: signedUrl,
      atualizado_em: new Date().toISOString(),
    }).eq("id", agreement.id);

    // Audit log
    await sb.from("audit_logs").insert({
      tenant_id: agreement.tenant_id,
      entity_type: "signed_agreement",
      entity_id: agreement.id,
      action: "agreement.signed",
      action_description: `Acordo assinado por todas as partes (doc_token: ${docToken})`,
      actor_type: "system",
      source: "zapsign-webhook",
      criticality: "high",
    }).then(() => {}).catch(() => {});

    // Gerar pagamento
    const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/generate-payment`;
    const dados = agreement.dados_preenchidos as any || {};
    try {
      await fetch(fnUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
        body: JSON.stringify({
          caso_id: agreement.caso_id,
          acordo_id: agreement.id,
          tenant_id: agreement.tenant_id,
          tipo_acordo: dados.TIPO_ACORDO || "avista",
          valor_total: parseFloat(dados.VALOR_ACORDADO) || 0,
          valor_entrada: parseFloat(dados.VALOR_ENTRADA) || 0,
          numero_parcelas: parseInt(dados.NUMERO_PARCELAS) || 1,
          valor_parcela: parseFloat(dados.VALOR_PARCELA) || 0,
          data_entrada: dados.DATA_ENTRADA || null,
        }),
      });
    } catch (e) {
      console.error("generate-payment call failed:", e);
    }

    // Notificar via WhatsApp
    if (phone) {
      try {
        const msgUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
        await fetch(msgUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
          body: JSON.stringify({
            action: "send", phone, tenant_id: agreement.tenant_id,
            message: `Contrato assinado por todas as partes! ✅ Já estou gerando o link de pagamento para o senhor/a senhora.`,
          }),
        });
      } catch (e) {
        console.error("send-message call failed:", e);
      }
    }
  } else if (event === "signer_signed" || event === "SIGNER_SIGNED") {
    await sb.from("notifications").insert({
      tenant_id: agreement.tenant_id,
      type: "acordo_assinatura_parcial",
      title: "Signatário assinou",
      message: `${body.signer?.name || "Um signatário"} assinou o acordo de ${nome}.`,
      link: `/agreements/${agreement.id}`,
      read: false,
    }).then(() => {}).catch(() => {});

  } else if (event === "signer_refused" || event === "SIGNER_REFUSED") {
    await sb.from("signed_agreements").update({
      status: "recusado",
      motivo_rejeicao: body.signer?.refuse_reason || "Signatário recusou",
      atualizado_em: new Date().toISOString(),
    }).eq("id", agreement.id);

    // Audit log
    await sb.from("audit_logs").insert({
      tenant_id: agreement.tenant_id,
      entity_type: "signed_agreement",
      entity_id: agreement.id,
      action: "agreement.refused",
      action_description: `Acordo recusado por ${body.signer?.name || "signatário"}: ${body.signer?.refuse_reason || "sem motivo"}`,
      actor_type: "system",
      source: "zapsign-webhook",
      criticality: "high",
    }).then(() => {}).catch(() => {});
  }

  return okResponse({ received: true });
}));
