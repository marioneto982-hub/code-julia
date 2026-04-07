/**
 * generate-agreement
 *
 * Gera uma confissão de dívida para um caso:
 *   1. Valida payload (caso_id, tenant_id obrigatórios)
 *   2. Busca devedor + tenant via adminClient
 *   3. Busca template ativo do tipo confissao_divida do tenant
 *   4. Preenche variáveis do template com dados do devedor/dívida
 *   5. Insere em signed_agreements com status 'aguardando_revisao'
 *   6. Retorna { ok: true, agreement_id }
 *
 * Try/catch global → retorna HTTP 200 com { ok: false, error } em qualquer falha.
 */

import { guardedHandler, adminClient, okResponse } from "../_shared/guardrails.ts";

// ─── Helper: fill {{VARIABLE}} placeholders ───────────────────────────────────

function fillTemplate(html: string, vars: Record<string, string>): string {
  return html.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => vars[key] ?? `[${key}]`);
}

// ─── Handler ─────────────────────────────────────────────────────────────────

Deno.serve(guardedHandler("generate-agreement", async (req) => {
  try {
    const body = await req.json();
    const { caso_id, tenant_id, acordo_id, dados_documento } = body as {
      caso_id?: string;
      tenant_id?: string;
      acordo_id?: string;
      dados_documento?: Record<string, string>;
    };

    if (!caso_id || !tenant_id) {
      return okResponse({ ok: false, error: "caso_id e tenant_id são obrigatórios" });
    }

    const sb = adminClient();

    // ── 1. Fetch case + debtor ────────────────────────────────────────────────
    const { data: caso, error: caseErr } = await sb
      .from("collection_cases")
      .select("*, debtors(*), portfolios(name)")
      .eq("id", caso_id)
      .eq("tenant_id", tenant_id)
      .single();

    if (caseErr || !caso) {
      return okResponse({ ok: false, error: `Caso não encontrado: ${caseErr?.message ?? "sem dados"}` });
    }

    const debtor = caso.debtors as Record<string, string> | null;
    if (!debtor) {
      return okResponse({ ok: false, error: "Devedor não encontrado para este caso" });
    }

    // ── 2. Fetch debts ────────────────────────────────────────────────────────
    const { data: debts } = await sb
      .from("debts")
      .select("*")
      .eq("debtor_id", debtor.id)
      .eq("tenant_id", tenant_id)
      .order("due_date")
      .limit(10);

    // ── 3. Fetch active template ──────────────────────────────────────────────
    const { data: template } = await sb
      .from("document_templates")
      .select("id, conteudo_html")
      .eq("tenant_id", tenant_id)
      .eq("ativo", true)
      .eq("tipo", "confissao_divida")
      .maybeSingle();

    const extra = dados_documento ?? {};
    const firstDebt = (debts ?? [])[0] as Record<string, unknown> | undefined;

    // ── 4. Build template variables ───────────────────────────────────────────
    const templateVars: Record<string, string> = {
      NOME_DEVEDOR:             debtor.name ?? "",
      CPF_DEVEDOR:              debtor.document_number ?? "",
      ENDERECO_DEVEDOR:         debtor.address_street ?? "",
      CIDADE:                   debtor.address_city ?? "",
      UF:                       debtor.address_state ?? "",
      CEP_DEVEDOR:              debtor.address_zip ?? "",
      TELEFONE:                 debtor.phone_primary ?? "",
      EMAIL:                    debtor.email ?? "",
      LOJA_ORIGEM:              (caso.portfolios as Record<string, string> | null)?.name ?? "",
      VALOR_ORIGINAL:           extra.valor_original ?? String(firstDebt?.total_amount ?? "0"),
      DATA_VENCIMENTO_ORIGINAL: extra.data_vencimento_original ?? String(firstDebt?.due_date ?? ""),
      DIAS_ATRASO:              extra.dias_atraso ?? String(firstDebt?.days_overdue ?? "0"),
      ORIGEM_DIVIDA:            extra.origem_divida ?? String(firstDebt?.description ?? ""),
      VALOR_ACORDADO:           extra.valor_acordado ?? "",
      PERCENTUAL_DESCONTO:      extra.percentual_desconto ?? "",
      TIPO_ACORDO:              extra.tipo_acordo ?? "avista",
      VALOR_ENTRADA:            extra.valor_entrada ?? "",
      DATA_ENTRADA:             extra.data_entrada ?? "",
      NUMERO_PARCELAS:          extra.numero_parcelas ?? "1",
      VALOR_PARCELA:            extra.valor_parcela ?? "",
      DATA_PRIMEIRA_PARCELA:    extra.data_primeira_parcela ?? "",
      FORMA_PAGAMENTO:          extra.forma_pagamento ?? "PIX",
      DATA_ASSINATURA:          new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }),
      CIDADE_ASSINATURA:        debtor.address_city ?? "",
      NOME_EMPRESA_CREDORA:     extra.nome_empresa ?? "",
      CNPJ_EMPRESA:             extra.cnpj_empresa ?? "",
      CIDADE_FORO:              extra.cidade_foro ?? debtor.address_city ?? "",
    };

    // ── 5. Fill template (fallback if no template configured) ─────────────────
    const baseHtml = template?.conteudo_html
      ?? `<p>Confissão de Dívida — {{NOME_DEVEDOR}} — R$\u00a0{{VALOR_ACORDADO}}</p>`;
    const filledHtml = fillTemplate(baseHtml, templateVars);

    // ── 6. Upsert into signed_agreements ─────────────────────────────────────
    const agreementId = acordo_id ?? crypto.randomUUID();
    const now = new Date().toISOString();

    if (acordo_id) {
      const { error: updateErr } = await sb
        .from("signed_agreements")
        .update({
          dados_preenchidos: templateVars,
          conteudo_gerado_html: filledHtml,
          status: "aguardando_revisao",
          template_id: template?.id ?? null,
          atualizado_em: now,
        })
        .eq("id", acordo_id);
      if (updateErr) {
        return okResponse({ ok: false, error: `Falha ao atualizar acordo: ${updateErr.message}` });
      }
    } else {
      const { error: insertErr } = await sb
        .from("signed_agreements")
        .insert({
          id: agreementId,
          tenant_id,
          caso_id,
          devedor_id: debtor.id,
          template_id: template?.id ?? null,
          dados_preenchidos: templateVars,
          conteudo_gerado_html: filledHtml,
          status: "aguardando_revisao",
          visto_pelo_gestor: false,
          criado_em: now,
          atualizado_em: now,
        });
      if (insertErr) {
        return okResponse({ ok: false, error: `Falha ao inserir acordo: ${insertErr.message}` });
      }
    }

    // ── 7. Audit log (best-effort, never blocks response) ─────────────────────
    sb.from("audit_logs").insert({
      tenant_id,
      entity_type: "signed_agreement",
      entity_id: agreementId,
      action: "agreement.generated",
      action_description: `Confissão de dívida gerada para ${debtor.name ?? "devedor"}`,
      actor_type: "system",
      source: "generate-agreement",
      criticality: "medium",
    }).then(() => null).catch(() => null);

    return okResponse({ ok: true, agreement_id: agreementId });

  } catch (err) {
    // Spec: try/catch retornando HTTP 200 em qualquer erro
    console.error("generate-agreement unhandled error:", err);
    return okResponse({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}));
