import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

serve(guardedHandler("generate-agreement", async (req) => {
  const body = await req.json();
  const { caso_id, acordo_id, tenant_id, dados_documento } = body;
  if (!caso_id || !tenant_id) return errorResponse("caso_id e tenant_id obrigatórios");

  const sb = adminClient();

  // Update status to generating and return immediately
  if (acordo_id) {
    await sb.from('signed_agreements').update({ status: 'gerando' }).eq('id', acordo_id);
  }

  // Process asynchronously
  const processAsync = async () => {
    try {
      // Fetch all data — campos corretos do schema
      const { data: caso } = await sb.from('collection_cases').select('*, debtors(*), portfolios(name)').eq('id', caso_id).is('deleted_at', null).single();
      if (!caso) throw new Error('Caso não encontrado');

      const debtor = caso.debtors as any;
      const { data: debts } = await sb.from('debts').select('*').eq('debtor_id', debtor.id).is('deleted_at', null).limit(5);
      const { data: template } = await sb.from('document_templates')
        .select('*').eq('tenant_id', tenant_id).eq('ativo', true).eq('tipo', 'confissao_divida').single();

      if (!template) throw new Error('Template não encontrado');

      const dados = dados_documento || {};
      const templateVars = {
        NOME_DEVEDOR: debtor.name || '',
        CPF_DEVEDOR: debtor.document_number || '',
        RG_DEVEDOR: dados.rg || '',
        ENDERECO_DEVEDOR: debtor.address_street || '',
        NUMERO_ENDERECO: debtor.address_number || '',
        BAIRRO: debtor.address_district || '',
        CIDADE: debtor.address_city || '',
        UF: debtor.address_state || '',
        CEP_DEVEDOR: debtor.address_zip || '',
        VALOR_ORIGINAL: dados.valor_original || (debts?.[0]?.total_amount || 0).toString(),
        DATA_VENCIMENTO_ORIGINAL: dados.data_vencimento_original || (debts?.[0]?.due_date || ''),
        DIAS_ATRASO: dados.dias_atraso || (debts?.[0]?.days_overdue || 0).toString(),
        ORIGEM_DIVIDA: dados.origem_divida || (debts?.[0]?.description || ''),
        LOJA_ORIGEM: dados.loja_origem || caso.portfolios?.name || '',
        VALOR_ACORDADO: dados.valor_acordado || '',
        PERCENTUAL_DESCONTO: dados.percentual_desconto || '',
        TIPO_ACORDO: dados.tipo_acordo || '',
        VALOR_ENTRADA: dados.valor_entrada || '',
        DATA_ENTRADA: dados.data_entrada || '',
        NUMERO_PARCELAS: dados.numero_parcelas || '',
        VALOR_PARCELA: dados.valor_parcela || '',
        DATA_PRIMEIRA_PARCELA: dados.data_primeira_parcela || '',
        DATA_ULTIMA_PARCELA: dados.data_ultima_parcela || '',
        FORMA_PAGAMENTO: dados.forma_pagamento || 'PIX',
        DATA_ASSINATURA: new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
        CIDADE_ASSINATURA: debtor.address_city || '',
        NOME_EMPRESA_CREDORA: dados.nome_empresa || '',
        CNPJ_EMPRESA: dados.cnpj_empresa || '',
        CIDADE_FORO: dados.cidade_foro || debtor.address_city || '',
      };

      // Use AI to fill template
      const apiKey = Deno.env.get("LOVABLE_API_KEY");
      const prompt = `Preencha o template HTML substituindo TODAS as variáveis {{VARIAVEL}} pelos valores fornecidos.

REGRAS:
1. CPF: formatar como XXX.XXX.XXX-XX
2. CNPJ: formatar como XX.XXX.XXX/XXXX-XX
3. CEP: formatar como XXXXX-XXX
4. Valores monetários: formatar como R$ X.XXX,XX
5. Valores por extenso: escrever completo em português
6. Datas: formatar como DD de [mês por extenso] de YYYY
7. Campos sem dados: substituir por <span style='color:red;font-weight:bold'>[DADO PENDENTE]</span>
8. NUNCA inventar dados. Use APENAS o fornecido.
9. Retorne APENAS o HTML final.

VARIÁVEIS:
${JSON.stringify(templateVars, null, 2)}

TEMPLATE:
${template.conteudo_html}`;

      const aiRes = await fetch("https://api.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash",
          messages: [
            { role: "system", content: "Você é um assistente jurídico especializado em contratos de recuperação de crédito." },
            { role: "user", content: prompt }
          ],
          max_tokens: 8000,
        }),
      });

      let generatedHtml = template.conteudo_html;
      if (aiRes.ok) {
        const aiData = await aiRes.json();
        const content = aiData.choices?.[0]?.message?.content || '';
        if (content) generatedHtml = content;
      }

      // Save to agreements
      const agreementId = acordo_id || crypto.randomUUID();
      const upsertData = {
        id: agreementId,
        tenant_id,
        caso_id,
        devedor_id: debtor.id,
        template_id: template.id,
        dados_preenchidos: templateVars,
        conteudo_gerado_html: generatedHtml,
        status: 'aguardando_revisao',
        visto_pelo_gestor: false,
        atualizado_em: new Date().toISOString(),
      };

      if (acordo_id) {
        await sb.from('signed_agreements').update(upsertData).eq('id', acordo_id);
      } else {
        await sb.from('signed_agreements').insert({ ...upsertData, criado_em: new Date().toISOString() });
      }

      // Audit log
      await sb.from('audit_logs').insert({
        tenant_id,
        entity_type: 'signed_agreement',
        entity_id: agreementId,
        action: 'agreement.generated',
        action_description: `Acordo gerado para ${debtor.name || 'devedor'}`,
        actor_type: 'system',
        source: 'generate-agreement',
        criticality: 'medium',
      }).then(() => {}).catch(() => {});

      // Notify manager
      await sb.from('notifications').insert({
        tenant_id,
        user_id: null,
        type: 'acordo_revisao',
        title: 'Acordo aguarda revisão',
        message: `Acordo de ${debtor.name || 'devedor'} gerado e aguarda sua aprovação.`,
        link: `/agreements/${agreementId}`,
        read: false,
      }).then(() => {}).catch(() => {});

    } catch (err) {
      console.error('generate-agreement async error:', err);
      if (acordo_id) {
        await sb.from('signed_agreements').update({
          status: 'aguardando_revisao',
          conteudo_gerado_html: `<p style="color:red">Erro ao gerar: ${err instanceof Error ? err.message : String(err)}</p>`,
        }).eq('id', acordo_id);
      }
    }
  };

  // Fire and forget
  (globalThis as any).EdgeRuntime?.waitUntil?.(processAsync()) || processAsync();

  return okResponse({ success: true, status: 'generating', agreement_id: acordo_id });
}));
