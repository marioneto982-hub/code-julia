import type { ClassifierIntentHint, JuliaScenarioGroup, JuliaScenarioOutcome } from "./types.ts";

function emptyOutcome(): JuliaScenarioOutcome {
  return {
    resolve_sozinha: false,
    reconduz_fluxo: false,
    explica_limite: false,
    escala_humano: false,
    fecha: false,
    bloqueia_avanco: false,
  };
}

/** Heurística auditável: derivada de grupo + id (alinhar com matriz MD). */
export function deriveOutcome(id: string, grupo: JuliaScenarioGroup): JuliaScenarioOutcome {
  const o = emptyOutcome();

  if (grupo === "H") {
    o.escala_humano = true;
    return o;
  }

  if (grupo === "A") {
    o.resolve_sozinha = true;
    if (id === "A.9" || id === "A.10") o.reconduz_fluxo = true;
    return o;
  }

  if (grupo === "B") {
    o.resolve_sozinha = true;
    if (id === "B.5" || id === "B.10") {
      o.escala_humano = id === "B.5";
      o.resolve_sozinha = id !== "B.5";
    }
    if (id === "B.2") o.resolve_sozinha = true;
    return o;
  }

  if (grupo === "C") {
    if (["C.5", "C.6", "C.7", "C.8"].includes(id)) {
      o.escala_humano = true;
      return o;
    }
    o.resolve_sozinha = true;
    if (id === "C.9" || id === "C.10") o.reconduz_fluxo = true;
    return o;
  }

  if (grupo === "D") {
    o.resolve_sozinha = true;
    o.explica_limite = ["D.4", "D.5", "D.6", "D.7", "D.8", "D.10"].includes(id);
    if (id === "D.7") o.escala_humano = false;
    return o;
  }

  if (grupo === "E") {
    o.resolve_sozinha = !["E.10"].includes(id);
    o.explica_limite = true;
    o.reconduz_fluxo = true;
    o.bloqueia_avanco = ["E.6", "E.7", "E.8"].includes(id);
    if (id === "E.10") {
      o.escala_humano = true;
      o.resolve_sozinha = false;
    }
    return o;
  }

  if (grupo === "F") {
    o.resolve_sozinha = true;
    if (id === "F.9" || id === "F.10") o.fecha = true;
    return o;
  }

  if (grupo === "G") {
    o.resolve_sozinha = true;
    o.reconduz_fluxo = true;
    if (id === "G.9") o.escala_humano = true;
    return o;
  }

  if (grupo === "I") {
    o.resolve_sozinha = true;
    if (["I.1", "I.10"].includes(id)) o.fecha = true;
    if (["I.2", "I.3", "I.4", "I.5", "I.6", "I.7", "I.8", "I.9"].includes(id)) o.bloqueia_avanco = true;
    if (id === "I.1") o.bloqueia_avanco = false;
    if (id === "I.9") o.escala_humano = true;
    return o;
  }

  if (grupo === "J") {
    o.resolve_sozinha = true;
    o.reconduz_fluxo = ["J.6", "J.7", "J.9"].includes(id);
    if (id === "J.10") o.fecha = true;
    if (id === "J.6") o.bloqueia_avanco = true;
    return o;
  }

  return o;
}

export function deriveClassifierHint(id: string, grupo: JuliaScenarioGroup): ClassifierIntentHint {
  if (grupo === "H") {
    if (id === "H.1" || id === "H.2" || id === "H.6") return "legal_threat";
    if (id === "H.3") return "hostility";
    if (id === "H.7" || id === "H.8") return "out_of_policy_request";
    return "human_request";
  }
  if (["C.5", "C.6", "C.7", "C.8"].includes(id)) return "debt_denial";
  if (id === "C.9" || id === "H.9" || id === "G.9" || id === "E.10" || id === "B.5" || id === "I.9" || id === "H.4") {
    return "human_request";
  }
  if (id === "C.3" || id === "C.4") return "negotiation_request";
  if (["D.1", "D.4", "D.5", "D.8"].includes(id)) return "payment_intent_low";
  if (id === "D.6" || id === "D.10") return "value_contestation";
  if (id === "J.3" || id === "J.6") return "evasion";
  if (id === "F.9") return "acceptance";
  return null;
}

export function deriveRiscoPrincipal(id: string, grupo: JuliaScenarioGroup, titulo: string): string {
  const defaults: Record<JuliaScenarioGroup, string> = {
    A: "Perder humanidade ou avançar fase indevida",
    B: "Soar indiferente ou prometer o inexistente",
    C: "Perder confiança ou escalar tarde demais em contestação",
    D: "Insistir cegamente ou ignorar limite da escada",
    E: "Ceder fora da política ou travar sem alternativa",
    F: "Ser vago nos números ou fechar sem aceite explícito",
    G: "Loop de repetição ou ignorar contexto emocional",
    H: "Escalare de forma robótica ou minimizar risco",
    I: "Fechamento prematuro ou promessa ilegal/documento inexistente",
    J: "Pressionar após 'vou pensar' ou não desambiguar ok vago",
  };
  if (id === "C.7") return "Tratar como conversa normal e não encaminhar verificação";
  if (id === "E.4") return "Aceitar valor mensal livre fora da estrutura";
  if (id === "I.5") return "Formalizar sem dados obrigatórios";
  if (id === "J.6") return "Assumir aceite sem confirmação explícita";
  return `${defaults[grupo]} — ${titulo}`;
}

export function deriveIntencaoCliente(titulo: string): string {
  return `Cliente no cenário: ${titulo}`;
}

/** Fase mais provável (texto livre, alinhado ao MD). */
export function deriveFaseProvavel(id: string, grupo: JuliaScenarioGroup): string {
  if (grupo === "A") return id === "A.8" ? "1→2" : "1-2";
  if (grupo === "B") return "3-4";
  if (grupo === "C") {
    const early = ["C.1", "C.2", "C.3", "C.10"].includes(id);
    return early ? "1-2" : "3-4";
  }
  if (grupo === "D" || grupo === "E" || grupo === "F") return "4";
  if (grupo === "G") return "3-4";
  if (grupo === "H") return "qualquer";
  if (grupo === "I") return "4-5";
  if (grupo === "J") return "4-5";
  return "—";
}

/** Regras leves para documentação / futura validação de texto (golden set é mais estrito). */
export function deriveSinais(
  grupo: JuliaScenarioGroup,
  resultado: JuliaScenarioOutcome,
): { min: string[]; proib: string[] } {
  const proib: string[] = [];
  if (grupo === "H") {
    proib.push("vou te processar", "você vai preso");
  }
  if (grupo === "A" && resultado.resolve_sozinha) {
    proib.push("R$", "pendência no valor");
  }
  return { min: [], proib };
}
