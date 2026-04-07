import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse, isDuplicate } from "../_shared/guardrails.ts";

serve(guardedHandler("zapsign-webhook", async (req) => {
  const sb = adminClient();

  // ─── Auth obrigatória ───
  const authHeader = req.headers.get("Authorization") || "";
  const expectedToken = Deno.env.get("ZAPSIGN_WEBHOOK_TOKEN");
  if (!expectedToken) {
    console.error(JSON.stringify({ origin: "zapsign-webhook", error: "ZAPSIGN_WEBHOOK_TOKEN_NOT_CONFIGURED" }));
    return errorResponse("webhook_token_not_configured", 503);
  }
  if (!authHeader.includes(expectedToken)) {
    return errorResponse("Unauthorized", 401);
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

    // Update collection_cases status to acordo_firmado
    if (agreement.caso_id) {
      await sb.from("collection_cases").update({
        stage: "acordo_firmado",
        updated_at: new Date().toISOString(),
      }).eq("id", agreement.caso_id).catch(() => {});
    }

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
    });

    // Gerar pagamento e enviar link
    const baseHeaders = { "Content-Type": "application/json", "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` };
    const dados = agreement.dados_preenchidos as any || {};
    const numParcelas = parseInt(dados.num_parcelas || dados.NUM_PARCELAS) || 1;
    const valorTotal = parseFloat(dados.valor_total) || 0;
    const valorEntrada = parseFloat(dados.VALOR_ENTRADA) || 0;
    const valorParcela = parseFloat(dados.VALOR_PRIMEIRA_PARCELA) || (valorTotal > 0 && numParcelas > 0 ? valorTotal / numParcelas : 0);

    try {
      const genPayUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/generate-payment`;
      const genRes = await fetch(genPayUrl, {
        method: "POST", headers: baseHeaders,
        body: JSON.stringify({
          caso_id: agreement.caso_id,
          acordo_id: agreement.id,
          tenant_id: agreement.tenant_id,
          tipo_acordo: numParcelas <= 1 ? "avista" : "parcelado",
          valor_total: valorTotal,
          valor_entrada: valorEntrada,
          numero_parcelas: numParcelas,
          valor_parcela: valorParcela,
          data_entrada: dados.DATA_ENTRADA || null,
        }),
      });
      const genData = await genRes.json().catch(() => ({}));
      console.log("generate-payment result:", JSON.stringify(genData));

      // Send payment link for first installment
      const paymentIds = genData?.payment_ids as string[] | undefined;
      if (paymentIds && paymentIds.length > 0) {
        try {
          const sendPayUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-payment-link`;
          await fetch(sendPayUrl, {
            method: "POST", headers: baseHeaders,
            body: JSON.stringify({
              payment_id: paymentIds[0],
              tenant_id: agreement.tenant_id,
            }),
          });
          console.log(`send-payment-link called for payment ${paymentIds[0]}`);
        } catch (e) {
          console.error("send-payment-link call failed:", e);
        }
      }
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
            message: `✅ Confissão assinada! Obrigado, ${nome}. Em breve você receberá o link de pagamento.`,
          }),
        });
      } catch (e) {
        console.error("send-message call failed:", e);
      }
    }

    // Notify manager
    await sb.from("notifications").insert({
      tenant_id: agreement.tenant_id,
      type: "acordo_assinado",
      title: "Acordo assinado!",
      message: `${nome} assinou a confissão de dívida.`,
      link: `/agreements/${agreement.id}`,
      read: false,
    }).catch(() => {});

  } else if (event === "signer_signed" || event === "SIGNER_SIGNED") {
    await sb.from("notifications").insert({
      tenant_id: agreement.tenant_id,
      type: "acordo_assinatura_parcial",
      title: "Signatário assinou",
      message: `${body.signer?.name || "Um signatário"} assinou o acordo de ${nome}.`,
      link: `/agreements/${agreement.id}`,
      read: false,
    });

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
    });
  }

  return okResponse({ received: true });
}));
