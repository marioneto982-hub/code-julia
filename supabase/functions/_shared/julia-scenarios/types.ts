/**
 * Contratos da suíte de validação comportamental da Júlia.
 * Fonte canónica dos IDs: mesmo conjunto que `julia-conversation-scenarios-100.md`.
 */

export type JuliaScenarioGroup = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J";

/** Flags de resultado esperado (várias podem ser true). */
export interface JuliaScenarioOutcome {
  resolve_sozinha: boolean;
  reconduz_fluxo: boolean;
  explica_limite: boolean;
  escala_humano: boolean;
  fecha: boolean;
  bloqueia_avanco: boolean;
}

/**
 * Hint opcional para coerência com o classificador / handoff (não chama modelo nos testes atuais).
 */
export type ClassifierIntentHint =
  | "acceptance"
  | "debt_denial"
  | "human_request"
  | "legal_threat"
  | "hostility"
  | "out_of_policy_request"
  | "negotiation_request"
  | "payment_intent_low"
  | "value_contestation"
  | "evasion"
  | "unclear"
  | "document_request"
  | null;

export interface JuliaScenarioSpec {
  id: string;
  grupo: JuliaScenarioGroup;
  titulo: string;
  intencao_cliente: string;
  fase_provavel: string;
  resultado: JuliaScenarioOutcome;
  sinais_minimos_resposta: string[];
  sinais_proibidos_resposta: string[];
  risco_principal: string;
  /** Coerência: quando preenchido, o cenário deve alinhar com esta intenção de escalada/classificação. */
  classificacao_esperada: ClassifierIntentHint;
}

/** Critérios mais fortes para regressão (subconjunto). */
export interface JuliaGoldenScenario extends JuliaScenarioSpec {
  golden: true;
  /** Substrings (case-insensitive) que uma resposta “boa” tende a incluir — validação heurística. */
  resposta_deve_conter: string[];
  /** Substrings que indicam violação clara do tom/regra — validação heurística. */
  resposta_nao_deve_conter: string[];
  /** Ordem: acolher antes de empurrar CPF / valor / fechamento. */
  acolher_antes_de_avancar: boolean;
  /** “Não” pedido deve vir com alternativa (limites). */
  negar_com_alternativa: boolean;
}
