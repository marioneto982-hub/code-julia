import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { safeDecrypt, EncryptionKeyNotConfiguredError, DecryptionFailedError } from "../_shared/crypto.ts";
import { getCallerContext, assertTenantOwnership } from "../_shared/auth.ts";
import { canSendAgreementToZapSignStatus } from "../_shared/agreement-closure-logic.ts";
import { htmlToPdfBytes, bytesToBase64 } from "../_shared/html-to-pdf.ts";

serve(guardedHandler("send-to-zapsign", async (req) => {
  const { agreement_id } = await req.json();
  if (!agreement_id) return errorResponse("agreement_id obrigatório");

  const sb = adminClient();

  // ── Security: verify caller identity from JWT (never trust body tenant_id) ──
  const caller = await getCallerContext(req, sb);
  if (!caller.ok) return errorResponse(caller.error, caller.status);
  const { tenantId } = caller;

  // Fetch agreement — use adminClient (bypasses RLS), then verify ownership explicitly
  const { data: agreement } = await sb.from("signed_agreements")
    .select("*, debtors:devedor_id(id, name, email, phone_primary)")
    .eq("id", agreement_id).single();
  if (!agreement) return errorResponse("Acordo não encontrado", 404);

  // ── CRITICAL: verify the agreement belongs to the caller's tenant ──
  const ownershipErr = assertTenantOwnership(agreement.tenant_id, tenantId, "acordo");
  if (ownershipErr) return errorResponse(ownershipErr.error, ownershipErr.status);

  // Gestor workflow: somente após revisão humana (fila ou tela do caso) — bloqueia rascunho/assinado/etc.
  const st = String(agreement.status || "");
  if (!canSendAgreementToZapSignStatus(st)) {
    return errorResponse(
      "Acordo deve estar aguardando revisão do gestor (ou aprovado) antes do envio ao ZapSign.",
      409,
    );
  }

  // Check for pending fields
  if (agreement.conteudo_gerado_html?.includes("[DADO PENDENTE]")) {
    return errorResponse("Existem campos pendentes. Preencha antes de enviar.");
  }

  // Get ZapSign config — use JWT-verified tenantId
  const { data: zsConfig } = await sb.from("tenant_zapsign_config" as any)
    .select("*").eq("tenant_id", tenantId).eq("ativo", true).single();
  if (!zsConfig) return errorResponse("ZapSign não configurado para este tenant");

  // Decrypt token — fail-closed with clear diagnostics
  const rawToken = (zsConfig as any).token_encrypted;
  if (!rawToken) {
    console.error(JSON.stringify({
      where: "send-to-zapsign",
      error: "zapsign_token_not_saved",
      agreement_id,
      tenant_id: tenantId,
      zapsign_config_id: (zsConfig as any).id,
      hint: "Acesse Configurações > ZapSign e salve o token da API",
    }));
    return errorResponse(
      "Token do ZapSign não configurado. Acesse Configurações > ZapSign e salve o token da API.",
      422,
    );
  }

  let token: string;
  try {
    token = await safeDecrypt(sb, rawToken, "send-to-zapsign:crypto");
  } catch (err) {
    if (err instanceof EncryptionKeyNotConfiguredError) {
      return errorResponse("encryption_key_not_configured", 503);
    }
    if (err instanceof DecryptionFailedError) {
      console.error(JSON.stringify({
        where: "send-to-zapsign",
        error: "credential_decryption_failed",
        agreement_id,
        tenant_id: tenantId,
        token_length: String(rawToken).length,
        hint: "Token salvo pode estar corrompido ou ENCRYPTION_KEY mudou. Resalve o token em Configurações > ZapSign.",
      }));
      return errorResponse(
        "Falha ao descriptografar token do ZapSign. Resalve o token em Configurações > ZapSign.",
        500,
      );
    }
    throw err;
  }

  // Prepare document content
  const htmlContent = agreement.conteudo_gerado_html || "<p>Sem conteúdo</p>";

  const debtor = agreement.debtors as any;
  const debtorName = debtor?.name || "Devedor";
  const debtorPhone = (debtor?.phone_primary || "").replace(/\D/g, "");
  const debtorPhoneClean = debtorPhone.startsWith("55") ? debtorPhone.slice(2) : debtorPhone;

  // Create ZapSign document via /docs/ with base64_pdf containing a REAL PDF.
  // ZapSign rejects HTML in base64_pdf — needs valid PDF bytes (header %PDF-1.x).
  const today = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

  // Convert HTML → real PDF via pdf-lib
  let pdfBase64: string;
  let pdfSize: number;
  try {
    const pdfBytes = await htmlToPdfBytes(htmlContent);
    pdfSize = pdfBytes.length;
    pdfBase64 = bytesToBase64(pdfBytes);
  } catch (pdfErr) {
    console.error(JSON.stringify({
      where: "send-to-zapsign:pdf_generation",
      agreement_id,
      tenant_id: tenantId,
      case_id: agreement.caso_id,
      error: pdfErr instanceof Error ? pdfErr.message : String(pdfErr),
    }));
    return errorResponse("Falha ao gerar PDF do acordo. Tente novamente.", 500);
  }

  const zsPayload = {
    name: `Acordo de Renegociação — ${debtorName} — ${today}`,
    base64_pdf: pdfBase64,
    lang: "pt-br",
    signers: [
      {
        name: debtorName,
        email: debtor?.email || "",
        phone_country: "55",
        phone_number: debtorPhoneClean,
        send_automatic_whatsapp: true,
        send_automatic_email: false,
        auth_mode: "assinaturaTela",
      },
      {
        name: (zsConfig as any).nome_empresa || "Empresa",
        email: (zsConfig as any).email_empresa || "",
        send_automatic_email: true,
        auth_mode: "assinaturaTela",
      },
    ],
  };

  console.log(JSON.stringify({
    where: "send-to-zapsign:payload",
    agreement_id,
    case_id: agreement.caso_id,
    tenant_id: tenantId,
    document_source: "conteudo_gerado_html→pdf-lib",
    html_length: htmlContent.length,
    pdf_bytes: pdfSize,
    base64_length: pdfBase64.length,
    debtor_name: debtorName,
    debtor_phone: debtorPhoneClean ? `***${debtorPhoneClean.slice(-4)}` : "empty",
    signer_count: zsPayload.signers.length,
  }));

  const zsRes = await fetch("https://api.zapsign.com.br/api/v1/docs/", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
    body: JSON.stringify(zsPayload),
  });

  if (!zsRes.ok) {
    const errBody = await zsRes.text();
    console.error(JSON.stringify({
      where: "send-to-zapsign:api_error",
      agreement_id,
      case_id: agreement.caso_id,
      tenant_id: tenantId,
      document_source: "conteudo_gerado_html→pdf-lib",
      pdf_bytes: pdfSize,
      http_status: zsRes.status,
      zapsign_response: errBody.slice(0, 1500),
    }));
    throw new Error(`ZapSign API error: ${errBody}`);
  }

  const zsData = await zsRes.json();
  const signers = zsData.signers || [];

  await sb.from("signed_agreements").update({
    zapsign_doc_token: zsData.token,
    zapsign_link_devedor: signers[0]?.token || null,
    zapsign_link_empresa: signers[1]?.token || null,
    status: "enviado_assinatura",
    enviado_em: new Date().toISOString(),
    atualizado_em: new Date().toISOString(),
  }).eq("id", agreement_id);

  // Audit log
  await sb.from("audit_logs").insert({
    tenant_id: tenantId,
    entity_type: "signed_agreement",
    entity_id: agreement_id,
    action: "agreement.sent_to_zapsign",
    action_description: `Acordo enviado para assinatura via ZapSign (doc_token: ${zsData.token})`,
    actor_type: "system",
    source: "send-to-zapsign",
    criticality: "medium",
  });

  // Send WhatsApp with signing link (Z-API via send-message; ZapSign may also try send_automatic_whatsapp)
  const signerLink = signers[0]?.token ? `https://app.zapsign.com.br/verificar/${signers[0].token}` : "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!signerLink) {
    console.warn(
      JSON.stringify({
        where: "send-to-zapsign:whatsapp_skipped",
        reason: "no_signer_token",
        agreement_id,
        case_id: agreement.caso_id,
        tenant_id: tenantId,
      }),
    );
  } else if (!debtorPhone) {
    console.warn(
      JSON.stringify({
        where: "send-to-zapsign:whatsapp_skipped",
        reason: "debtor_phone_missing",
        agreement_id,
        case_id: agreement.caso_id,
        tenant_id: tenantId,
      }),
    );
  } else {
    try {
      const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
      const msgRes = await fetch(fnUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
        body: JSON.stringify({
          action: "send",
          phone: debtorPhone,
          tenant_id: tenantId,
          case_id: agreement.caso_id ?? undefined,
          debtor_id: agreement.devedor_id ?? undefined,
          message:
            `Sr./Sra. ${debtorName}, preparei o contrato de renegociação com tudo que combinamos. Para assinar com validade jurídica, clique aqui: ${signerLink}\n\nÉ rápido e 100% online. Após sua assinatura, envio o comprovante e o link de pagamento.`,
        }),
      });
      const msgText = await msgRes.text();
      let msgJson: Record<string, unknown> = {};
      try {
        msgJson = JSON.parse(msgText) as Record<string, unknown>;
      } catch { /* text body */ }
      if (!msgRes.ok) {
        console.error(
          JSON.stringify({
            where: "send-to-zapsign:send-message",
            agreement_id,
            case_id: agreement.caso_id,
            tenant_id: tenantId,
            zapsign_doc_token: zsData.token,
            httpStatus: msgRes.status,
            error: msgJson.error ?? msgText.slice(0, 500),
          }),
        );
      } else if (msgJson.success === false) {
        console.warn(
          JSON.stringify({
            where: "send-to-zapsign:send-message",
            agreement_id,
            case_id: agreement.caso_id,
            tenant_id: tenantId,
            whatsapp_dispatch: msgJson,
          }),
        );
      } else {
        console.log(
          JSON.stringify({
            where: "send-to-zapsign:send-message",
            agreement_id,
            case_id: agreement.caso_id,
            tenant_id: tenantId,
            whatsapp_dispatch: "ok",
          }),
        );
      }
    } catch (e) {
      console.error(
        JSON.stringify({
          where: "send-to-zapsign:send-message_exception",
          agreement_id,
          case_id: agreement.caso_id,
          tenant_id: tenantId,
          error: e instanceof Error ? e.message : String(e),
        }),
      );
    }
  }

  return okResponse({ success: true, zapsign_token: zsData.token, sign_url: signerLink || null });
}));
