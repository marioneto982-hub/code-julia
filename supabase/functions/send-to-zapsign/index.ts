import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { safeDecrypt, EncryptionKeyNotConfiguredError, DecryptionFailedError } from "../_shared/crypto.ts";
import { getCallerContext, assertTenantOwnership } from "../_shared/auth.ts";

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

  // Check for pending fields
  if (agreement.conteudo_gerado_html?.includes("[DADO PENDENTE]")) {
    return errorResponse("Existem campos pendentes. Preencha antes de enviar.");
  }

  // Get ZapSign config — use JWT-verified tenantId
  const { data: zsConfig } = await sb.from("tenant_zapsign_config" as any)
    .select("*").eq("tenant_id", tenantId).eq("ativo", true).single();
  if (!zsConfig) return errorResponse("ZapSign não configurado para este tenant");

  // Decrypt token — fail-closed
  let token: string;
  try {
    token = await safeDecrypt(sb, (zsConfig as any).token_encrypted, "send-to-zapsign:crypto");
  } catch (err) {
    if (err instanceof EncryptionKeyNotConfiguredError) {
      return errorResponse("encryption_key_not_configured", 503);
    }
    if (err instanceof DecryptionFailedError) {
      return errorResponse("credential_decryption_failed", 500);
    }
    throw err;
  }

  // Upload HTML as PDF to storage
  const htmlContent = agreement.conteudo_gerado_html || "<p>Sem conteúdo</p>";
  const filePath = `${tenantId}/${agreement_id}/final.html`;
  await sb.storage.from("agreements-docs").upload(filePath, new TextEncoder().encode(htmlContent), {
    contentType: "text/html", upsert: true,
  });
  const { data: urlData } = sb.storage.from("agreements-docs").getPublicUrl(filePath);
  const pdfUrl = urlData.publicUrl;

  // Update agreement with PDF URL
  await sb.from("signed_agreements").update({ conteudo_pdf_url: pdfUrl }).eq("id", agreement_id);

  const debtor = agreement.debtors as any;
  const debtorName = debtor?.name || "Devedor";
  const debtorPhone = (debtor?.phone_primary || "").replace(/\D/g, "");
  const debtorPhoneClean = debtorPhone.startsWith("55") ? debtorPhone.slice(2) : debtorPhone;

  // Create ZapSign document
  const today = new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const zsPayload = {
    name: `Acordo de Renegociação — ${debtorName} — ${today}`,
    url_pdf: pdfUrl,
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

  const zsRes = await fetch("https://api.zapsign.com.br/api/v1/docs/", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
    body: JSON.stringify(zsPayload),
  });

  if (!zsRes.ok) {
    const errBody = await zsRes.text();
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

  // Send WhatsApp with signing link
  const signerLink = signers[0]?.token ? `https://app.zapsign.com.br/verificar/${signers[0].token}` : "";
  if (signerLink && debtorPhone) {
    try {
      const fnUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/send-message`;
      await fetch(fnUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}` },
        body: JSON.stringify({
          action: "send", phone: debtorPhone, tenant_id: tenantId,
          message: `Sr./Sra. ${debtorName}, preparei o contrato de renegociação com tudo que combinamos. Para assinar com validade jurídica, clique aqui: ${signerLink}\n\nÉ rápido e 100% online. Após sua assinatura, envio o comprovante e o link de pagamento.`,
        }),
      });
    } catch (e) {
      console.error("send-message call failed:", e);
    }
  }

  return okResponse({ success: true, zapsign_token: zsData.token, sign_url: signerLink || null });
}));
