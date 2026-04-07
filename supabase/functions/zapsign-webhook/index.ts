import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse, isDuplicate } from "../_shared/guardrails.ts";

/** Converte "R$ 1.500,00" → 1500. Retorna 0 se inválido. */
function parseBRL(v: unknown): number {
  if (typeof v !== "string") return 0;
  const cleaned = v.replace(/[R$\s.]/g, "").replace(",", ".");
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/** Comparação em tempo constante (apenas quando os comprimentos coincidem). */
function timingSafeEqualAscii(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  if (ba.length !== bb.length) return false;
  return crypto.subtle.timingSafeEqual(ba, bb);
}

/**
 * Auth do webhook ZapSign (fail-closed, sem substring):
 * - Forma preferida: cabeçalho exatamente `Authorization: Bearer <ZAPSIGN_WEBHOOK_TOKEN>` (token após um espaço, sem lixo).
 * - Compat estreita: se não houver prefixo `Bearer`, aceita-se somente se o valor trimmed do header for **igual** ao segredo inteiro (nunca includes).
 */
function isValidZapsignWebhookAuth(authHeaderRaw: string | null, expectedSecret: string): boolean {
  const h = (authHeaderRaw ?? "").trim();
  if (!h || !expectedSecret) return false;

  const bearerMatch = /^Bearer\s+(\S+)$/i.exec(h);
  if (bearerMatch) {
    return timingSafeEqualAscii(bearerMatch[1], expectedSecret);
  }

  return timingSafeEqualAscii(h, expectedSecret);
}

serve(guardedHandler("zapsign-webhook", async (req) => {
  // ─── Auth antes de body / side-effects / adminClient ───
  const secretRaw = Deno.env.get("ZAPSIGN_WEBHOOK_TOKEN");
  const secret = (secretRaw ?? "").trim();
  if (!secret) {
    console.error(JSON.stringify({ origin: "zapsign-webhook", error: "ZAPSIGN_WEBHOOK_TOKEN_NOT_CONFIGURED" }));
    return errorResponse("webhook_token_not_configured", 503);
  }

  const authHeader = req.headers.get("Authorization");
  if (!isValidZapsignWebhookAuth(authHeader, secret)) {
    console.error(JSON.stringify({
      origin: "zapsign-webhook",
      error: "unauthorized",
      hint: "expected Authorization Bearer <token> or exact raw token value",
    }));
    return errorResponse("unauthorized", 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json() as Record<string, unknown>;
  } catch {
    return errorResponse("invalid_json", 400);
  }

  const sb = adminClient();
  const b = body as Record<string, any>;
  const event = b.event_name || b.type;
  const docToken = b.doc?.token || b.token;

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
    const signedUrl = b.doc?.signed_file?.url || b.signed_file_url || null;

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
      }).eq("id", agreement.caso_id).then(() => {}).catch(() => {});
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

    // Side-effects críticos (pagamento, link, avisos) — fila com retry; não bloquear o webhook HTTP
    if (agreement.caso_id) {
      const dados = agreement.dados_preenchidos as any || {};
      const numParcelas = parseInt(dados.num_parcelas ?? dados.NUM_PARCELAS) || 1;
      const valorTotal = parseFloat(dados.valor_total) || parseBRL(dados.VALOR_TOTAL) || 0;
      const valorParcela = parseFloat(dados.valor_parcela) || parseBRL(dados.VALOR_PRIMEIRA_PARCELA) ||
        (valorTotal > 0 && numParcelas > 0 ? valorTotal / numParcelas : 0);
      const valorEntrada = parseFloat(dados.valor_entrada) || parseBRL(dados.VALOR_ENTRADA) || valorParcela;

      const jobPayload = {
        generate_payment: {
          caso_id: agreement.caso_id,
          acordo_id: agreement.id,
          tenant_id: agreement.tenant_id,
          tipo_acordo: numParcelas <= 1 ? "avista" : "parcelado",
          valor_total: valorTotal,
          valor_entrada: valorEntrada,
          numero_parcelas: numParcelas,
          valor_parcela: valorParcela,
          data_entrada: dados.data_primeiro_vencimento || dados.DATA_PRIMEIRA_PARCELA || null,
        },
        debtor_phone: phone || null,
        debtor_name: nome,
        manager_notification: {
          title: "Acordo assinado!",
          message: `${nome} assinou a confissão de dívida.`,
          link: `/agreements/${agreement.id}`,
        },
      };

      const { error: jobErr } = await sb.from("zapsign_post_sign_jobs").insert({
        tenant_id: agreement.tenant_id,
        signed_agreement_id: agreement.id,
        caso_id: agreement.caso_id,
        doc_token: docToken,
        payload: jobPayload,
        status: "pending",
        next_retry_at: new Date().toISOString(),
      });

      if (jobErr) {
        if (jobErr.code === "23505") {
          console.log(JSON.stringify({ origin: "zapsign-webhook", note: "post_sign_job_already_exists", agreement_id: agreement.id }));
        } else {
          console.error(JSON.stringify({ origin: "zapsign-webhook", error: jobErr.message, code: jobErr.code }));
        }
      }
    } else {
      console.log(JSON.stringify({ origin: "zapsign-webhook", note: "post_sign_job_skipped_no_caso_id", agreement_id: agreement.id }));
    }

  } else if (event === "signer_signed" || event === "SIGNER_SIGNED") {
    await sb.from("notifications").insert({
      tenant_id: agreement.tenant_id,
      type: "acordo_assinatura_parcial",
      title: "Signatário assinou",
      message: `${b.signer?.name || "Um signatário"} assinou o acordo de ${nome}.`,
      link: `/agreements/${agreement.id}`,
      read: false,
    });

  } else if (event === "signer_refused" || event === "SIGNER_REFUSED") {
    await sb.from("signed_agreements").update({
      status: "recusado",
      motivo_rejeicao: b.signer?.refuse_reason || "Signatário recusou",
      atualizado_em: new Date().toISOString(),
    }).eq("id", agreement.id);

    // Audit log
    await sb.from("audit_logs").insert({
      tenant_id: agreement.tenant_id,
      entity_type: "signed_agreement",
      entity_id: agreement.id,
      action: "agreement.refused",
      action_description: `Acordo recusado por ${b.signer?.name || "signatário"}: ${b.signer?.refuse_reason || "sem motivo"}`,
      actor_type: "system",
      source: "zapsign-webhook",
      criticality: "high",
    });
  }

  return okResponse({ received: true });
}));
