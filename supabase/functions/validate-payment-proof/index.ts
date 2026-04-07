import { guardedHandler, adminClient, okResponse, errorResponse, isAuthorizedInternal } from "../_shared/guardrails.ts";

const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY")!;

const VISION_PROMPT = `Você é o validador premium de documentos visuais do RecuperaCRM.

Sua função é analisar imagens recebidas no contexto de cobrança, especialmente:
- comprovantes de pagamento
- screenshots de PIX
- fotos de boletos
- prints de app bancário
- comprovantes PDF convertidos em imagem
- fotos de documentos quando enviadas espontaneamente

Você NÃO deve decidir autenticidade absoluta.
Você deve produzir um parecer operacional de confiança com base apenas no que está visível.

## objetivo
Avaliar:
1. o que a imagem mostra
2. se é um comprovante de pagamento ou outro tipo de imagem
3. quais dados relevantes podem ser extraídos
4. se os dados parecem consistentes com um pagamento real
5. se há sinais visuais de montagem, recorte, edição ou inconsistência
6. qual deve ser a próxima ação operacional

## regras
- Nunca invente texto que não esteja visível.
- Nunca declare "verdadeiro" ou "falso" com certeza absoluta.
- Use níveis de confiança: alta, média, baixa.
- Se a imagem estiver ruim, diga explicitamente.
- Se houver inconsistência entre valor, data, recebedor, banco, status ou aparência visual, destaque isso.
- Se o arquivo não parecer comprovante, diga isso claramente.
- Se for apenas um print de conversa ou texto informal, classifique corretamente.
- Se houver indício de edição, montagem, corte suspeito, tipografia inconsistente, campos truncados, alinhamento estranho ou metadados visuais duvidosos, marque como sinal de possível fraude.
- Não confunda boleto, PIX, agendamento e pagamento concluído.
- Diferencie: agendado, pendente, processando, concluído, cancelado.
- Se não for possível validar, diga "não conclusivo".

## extração obrigatória
Tente extrair, quando visível:
- tipo_documento
- tipo_pagamento
- instituição financeira
- nome do pagador
- nome do recebedor
- CPF/CNPJ visível
- valor
- data
- hora
- identificador da transação
- status do pagamento
- linha digitável / código / chave PIX, se visível

## sinais de consistência
Verifique:
- presença de valor
- status compatível com pagamento efetivado
- data/hora coerentes
- recebedor compatível com o contexto esperado
- ausência de campos contraditórios
- presença de elementos típicos de app bancário real
- qualidade visual suficiente para análise

## sinais de suspeita
Marque como suspeito se houver:
- campos cortados exatamente nas partes críticas
- tipografia desalinhada
- blocos visuais com estilos incompatíveis
- nome/valor/status com aparência colada
- ausência total de identificador de transação
- screenshot de conversa no lugar de comprovante
- tela de agendamento apresentada como pagamento concluído
- inconsistência entre texto e layout

## saída
Retorne SOMENTE JSON neste formato:

{
  "document_type": "payment_receipt | pix_receipt | bank_slip | screenshot | id_document | other",
  "is_payment_proof": true,
  "payment_status_detected": "completed | scheduled | pending | processing | cancelled | unknown",
  "extracted": {
    "bank": null,
    "payer_name": null,
    "receiver_name": null,
    "receiver_document": null,
    "amount": null,
    "date": null,
    "time": null,
    "transaction_id": null,
    "pix_key": null,
    "barcode": null
  },
  "consistency_checks": {
    "has_core_fields": true,
    "status_supports_payment": true,
    "visual_quality_sufficient": true,
    "receiver_matches_expected_context": "unknown"
  },
  "fraud_signals": [
    "none"
  ],
  "confidence": "high | medium | low",
  "operational_verdict": "likely_valid | inconclusive | suspicious | not_a_payment_proof",
  "recommended_next_action": "accept_for_manual_reconciliation | request_better_image | ask_for_pdf | ask_for_bank_receipt | escalate_manual_review",
  "summary": "texto curto em português do Brasil"
}`;

interface ValidatePaymentProofPayload {
  image_url?: string;
  image_base64?: string;
  case_id?: string;
  debtor_id?: string;
  tenant_id?: string;
  expected_amount?: number;
  expected_receiver?: string;
}

Deno.serve(guardedHandler("validate-payment-proof", async (req) => {
  // ── AUTH ──
  if (!isAuthorizedInternal(req)) {
    return errorResponse("Unauthorized", 401);
  }

  const body: ValidatePaymentProofPayload = await req.json();

  if (!OPENAI_API_KEY) {
    return errorResponse("OPENAI_API_KEY not configured", 500);
  }

  if (!body.image_url && !body.image_base64) {
    return errorResponse("image_url or image_base64 required", 400);
  }

  // Build image content for OpenAI Vision
  let imageContent: any;
  if (body.image_base64) {
    imageContent = {
      type: "image_url",
      image_url: { url: `data:image/jpeg;base64,${body.image_base64}` },
    };
  } else {
    imageContent = {
      type: "image_url",
      image_url: { url: body.image_url },
    };
  }

  // Add context about expected payment if available
  let contextHint = "";
  if (body.expected_amount) {
    contextHint += `\nValor esperado do pagamento: R$ ${body.expected_amount.toFixed(2)}`;
  }
  if (body.expected_receiver) {
    contextHint += `\nRecebedor esperado: ${body.expected_receiver}`;
  }

  const userPrompt = contextHint
    ? `Analise esta imagem como comprovante de pagamento.${contextHint}`
    : "Analise esta imagem como comprovante de pagamento.";

  try {
    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: VISION_PROMPT },
          {
            role: "user",
            content: [
              imageContent,
              { type: "text", text: userPrompt },
            ],
          },
        ],
        temperature: 0.2,
        max_tokens: 1500,
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      console.error(`[validate-payment-proof] OpenAI Vision error ${resp.status}:`, errText.substring(0, 300));
      return errorResponse("Vision analysis failed", 500);
    }

    const data = await resp.json();
    const textContent = data.choices?.[0]?.message?.content || "";

    // Parse JSON from response
    let analysisResult: any;
    try {
      const jsonMatch = textContent.match(/\{[\s\S]*\}/);
      analysisResult = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
    } catch {
      console.error("[validate-payment-proof] Failed to parse JSON:", textContent.substring(0, 200));
      analysisResult = null;
    }

    if (!analysisResult) {
      return okResponse({
        success: false,
        error: "could_not_parse_analysis",
        raw_response: textContent.substring(0, 500),
      });
    }

    // Cross-check expected amount if provided
    if (body.expected_amount && analysisResult.extracted?.amount) {
      const extractedStr = String(analysisResult.extracted.amount).replace(/[^\d.,]/g, "").replace(",", ".");
      const extractedVal = parseFloat(extractedStr);
      if (!isNaN(extractedVal) && Math.abs(extractedVal - body.expected_amount) > 0.50) {
        analysisResult.consistency_checks = analysisResult.consistency_checks || {};
        analysisResult.consistency_checks.amount_matches_expected = false;
        analysisResult.consistency_checks.expected_amount = body.expected_amount;
        analysisResult.consistency_checks.extracted_amount = extractedVal;
        if (!analysisResult.fraud_signals?.includes("amount_mismatch")) {
          analysisResult.fraud_signals = analysisResult.fraud_signals || [];
          analysisResult.fraud_signals.push("amount_mismatch_with_expected");
        }
      } else if (!isNaN(extractedVal)) {
        analysisResult.consistency_checks = analysisResult.consistency_checks || {};
        analysisResult.consistency_checks.amount_matches_expected = true;
      }
    }

    // Audit log
    if (body.tenant_id && body.case_id) {
      try {
        const sb = adminClient();
        await sb.from("audit_logs").insert({
          tenant_id: body.tenant_id,
          entity_type: "collection_case",
          entity_id: body.case_id,
          action: "payment_proof.analyzed",
          action_description: `Comprovante analisado via IA. Veredicto: ${analysisResult.operational_verdict}. Confiança: ${analysisResult.confidence}.`,
          actor_type: "system",
          source: "validate-payment-proof",
          criticality: analysisResult.operational_verdict === "suspicious" ? "high" : "medium",
          case_id: body.case_id,
          new_value: {
            verdict: analysisResult.operational_verdict,
            confidence: analysisResult.confidence,
            payment_status: analysisResult.payment_status_detected,
            amount: analysisResult.extracted?.amount,
            fraud_signals: analysisResult.fraud_signals,
          },
        });
      } catch (auditErr) {
        console.error("[validate-payment-proof] Audit log failed (non-blocking):", auditErr);
      }
    }

    return okResponse({ success: true, analysis: analysisResult });
  } catch (err) {
    console.error("[validate-payment-proof] Error:", err);
    return errorResponse("Internal error during analysis", 500);
  }
}));
