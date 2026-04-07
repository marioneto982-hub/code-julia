/**
 * RECUPERACRM — Julia AI Consultation
 * 
 * Consulta o modelo IA para obter orientação sobre como responder
 * em cenários ambíguos, ANTES de gerar a resposta final.
 */

import type { StructuredUnderstanding } from "./julia-understanding.ts";
import type { ShortTermMemory } from "./julia-memory.ts";
import type { ConsultDecision } from "./julia-consult-decision.ts";

const OPENAI_BASE = "https://api.openai.com/v1";

export interface AiConsultResult {
  success: boolean;
  recommendedAction: string;      // e.g. "clarify_payment_date", "acknowledge_payment", "proceed_normally"
  suggestedApproach: string;      // brief guidance for response generation
  adjustedIntent?: string;        // corrected intent if AI disagrees with classification
  adjustedConfidence?: number;    // new confidence score
  shouldHandoff?: boolean;        // if AI determines handoff is needed
  handoffReason?: string;
}

/**
 * Consults the AI agent for guidance on ambiguous messages.
 * Returns recommendations that will inform the response generation.
 * 
 * Anti-loop: this function should only be called ONCE per message.
 * The caller is responsible for setting alreadyConsultedAi = true after calling.
 */
export async function consultAiAgentBeforeReply(
  understanding: StructuredUnderstanding,
  memory: ShortTermMemory,
  decision: ConsultDecision,
  context: {
    caseContext: string;
    history: string;
    currentPhase: number;
    firstName: string;
    rawMessage: string;
  },
  apiKey: string,
): Promise<AiConsultResult> {
  const defaultResult: AiConsultResult = {
    success: false,
    recommendedAction: "proceed_normally",
    suggestedApproach: "Responda normalmente seguindo o fluxo da fase atual.",
  };

  try {
    const systemPrompt = `Você é um supervisor de negociação de cobrança.
A agente Julia recebeu uma mensagem ambígua e está pedindo sua orientação ANTES de responder.

CONTEXTO DO CASO: ${context.caseContext}

FASE ATUAL: ${context.currentPhase}

MEMÓRIA DA CONVERSA:
${memory.resumo}
- Última pergunta da Julia: "${memory.ultimaPergunta}"
- Última oferta: "${memory.ultimaOferta || 'nenhuma'}"
- Data prometida: ${memory.dataPrometida || 'nenhuma'}
- Parcelas pedidas: ${memory.parcelasPedidas || 'nenhuma'}
- Flags: já pagou=${memory.flags.jaPagou}, pediu humano=${memory.flags.pediuHumano}, contestou=${memory.flags.contestouDivida}, aceitou=${memory.flags.aceitouProposta}, golpe/desconfiança=${memory.flags.mencionouGolpeOuFraude}, situação extrema=${memory.flags.situacaoFinanceiraExtrema}, prova/email=${memory.flags.pediuProvaFormalOuEmail}, ameaça/público=${memory.flags.ameacaOuPressaoPublica}

ENTENDIMENTO ESTRUTURADO:
- Texto normalizado: "${understanding.normalizedText}"
- Intenção classificada: ${understanding.intent} (confiança: ${understanding.confidence}%)
- Sentimento: ${understanding.sentiment}
- Entidades: valor=${understanding.entities.monetaryValue || 'N/A'}, data=${understanding.entities.dateReference || 'N/A'}, parcelas=${understanding.entities.installments || 'N/A'}
- Flags de ambiguidade: ${understanding.ambiguityFlags.join(', ') || 'nenhuma'}
- Intenções candidatas: ${understanding.candidateIntents.join(', ')}
- Slots faltando: ${understanding.missingSlots.join(', ') || 'nenhum'}

MOTIVOS DA CONSULTA: ${decision.reasons.join(', ')}
PRIORIDADE: ${decision.priority}

HISTÓRICO RECENTE:
${context.history}

Responda APENAS com JSON no formato:
{
  "recommendedAction": "string - ação recomendada (clarify_intent, clarify_payment, acknowledge_payment, confirm_date, proceed_negotiation, proceed_normally, handoff)",
  "suggestedApproach": "string - orientação curta de como Julia deve responder",
  "adjustedIntent": "string ou null - intenção corrigida se discordar da classificação",
  "adjustedConfidence": "number ou null - nova confiança",
  "shouldHandoff": "boolean - se deve escalar para humano",
  "handoffReason": "string ou null - motivo do handoff"
}`;

    const url = `${OPENAI_BASE}/chat/completions`;
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `Mensagem do devedor: "${context.rawMessage}"` },
        ],
        temperature: 0.3,
        max_tokens: 500,
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      console.error(`[julia-ai-consult] OpenAI API error: ${resp.status}`, errText.substring(0, 200));
      return defaultResult;
    }

    const data = await resp.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) return defaultResult;

    // Parse JSON from response (handle markdown code blocks)
    const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/) || [null, content];
    const parsed = JSON.parse(jsonMatch[1]!.trim());

    return {
      success: true,
      recommendedAction: parsed.recommendedAction || "proceed_normally",
      suggestedApproach: parsed.suggestedApproach || defaultResult.suggestedApproach,
      adjustedIntent: parsed.adjustedIntent || undefined,
      adjustedConfidence: typeof parsed.adjustedConfidence === "number" ? parsed.adjustedConfidence : undefined,
      shouldHandoff: parsed.shouldHandoff === true,
      handoffReason: parsed.handoffReason || undefined,
    };
  } catch (err) {
    console.error("[julia-ai-consult] Consultation failed:", err instanceof Error ? err.message : err);
    return defaultResult;
  }
}
