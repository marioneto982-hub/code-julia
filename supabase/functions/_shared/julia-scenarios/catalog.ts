import {
  deriveClassifierHint,
  deriveFaseProvavel,
  deriveIntencaoCliente,
  deriveOutcome,
  deriveRiscoPrincipal,
  deriveSinais,
} from "./derive.ts";
import { JULIA_SCENARIO_ID_TITLES } from "./id-titles.ts";
import type { JuliaScenarioGroup, JuliaScenarioSpec } from "./types.ts";

export function grupoFromId(id: string): JuliaScenarioGroup {
  const g = id[0];
  if (!"ABCDEFGHIJ".includes(g)) throw new Error(`ID inválido: ${id}`);
  return g as JuliaScenarioGroup;
}

const IDS_ORDERED: string[] = (() => {
  const ids: string[] = [];
  for (const g of "ABCDEFGHIJ") {
    for (let i = 1; i <= 10; i++) ids.push(`${g}.${i}`);
  }
  return ids;
})();

export function buildJuliaScenarioCatalog(): JuliaScenarioSpec[] {
  return IDS_ORDERED.map((id) => {
    const grupo = grupoFromId(id);
    const titulo = JULIA_SCENARIO_ID_TITLES[id];
    if (!titulo) throw new Error(`Título ausente para ${id}`);
    const resultado = deriveOutcome(id, grupo);
    const { min, proib } = deriveSinais(grupo, resultado);
    return {
      id,
      grupo,
      titulo,
      intencao_cliente: deriveIntencaoCliente(titulo),
      fase_provavel: deriveFaseProvavel(id, grupo),
      resultado,
      sinais_minimos_resposta: min,
      sinais_proibidos_resposta: proib,
      risco_principal: deriveRiscoPrincipal(id, grupo, titulo),
      classificacao_esperada: deriveClassifierHint(id, grupo),
    };
  });
}

export const JULIA_SCENARIO_CATALOG: readonly JuliaScenarioSpec[] = Object.freeze(buildJuliaScenarioCatalog());
