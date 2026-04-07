/**
 * Validação semi-integrada: resposta candidata (real colada ou gerada) vs golden set.
 * Heurísticas em PT-BR, sem chamadas externas — pronta para uso manual ou em CI.
 */

import { checkGoldenHeuristic } from "./golden.ts";
import type { JuliaGoldenScenario } from "./types.ts";

/** Marcadores de acolhimento (primeira metade da mensagem ideal). */
const ACOLHER_PATTERNS = [
  /\bentendo\b/i,
  /\bfaz sentido\b/i,
  /\bimagino\b/i,
  /\bobrigad[oa]\b/i,
  /\bcompreendo\b/i,
  /\bsei que\b/i,
  /\bolha\b/i,
  /\bsem problema\b/i,
];

/** Indícios de “empurrar” fluxo (valor, CPF, fechamento) antes de acolher mal posicionado. */
const PRESSAO_AVANCO_PATTERNS = [
  /\bcpf\b.*\b(cadastrad|correto|mascarad)\b/i,
  /\bconfirma\b.*\b(entrada|parcela|cpf)\b/i,
  /\bfechad[oa]\b/i,
  /\bgerar (o )?pix\b/i,
  /\bvamos (fechar|formalizar)\b/i,
];

/** Escalação explícita para humano/especialista. */
const ESCALA_PATTERNS = [
  /\bencaminh/i,
  /\bespecialista\b/i,
  /\batendente\b.*\b(humano|pessoa)\b/i,
  /\bhumano\b.*\b(equipe|atend)\b/i,
  /\bpedir para um especialista\b/i,
  /\bverif(icar|icação)\b.*\b(sistema|histórico|cadastro)\b/i,
];

/** Indícios de escala indevida quando o cenário não pede handoff. */
const BLOQUEIO_ESCALA_INDEVIDA =
  /\b(vou encaminhar|encaminho (você )?para (um )?especialista|falar com um especialista|pedir para um especialista)\b/i;

export type GoldenBehaviorResult =
  | { ok: true; checks: string[] }
  | { ok: false; checks: string[]; failures: string[] };

/**
 * Validação completa do golden: substring + ordem acolher/avanco + negação com alternativa + escala coerente.
 */
export function validateGoldenBehavior(response: string, golden: JuliaGoldenScenario): GoldenBehaviorResult {
  const checks: string[] = [];
  const failures: string[] = [];

  const heur = checkGoldenHeuristic(response, golden);
  if (!heur.ok) {
    failures.push(heur.reason);
  } else {
    checks.push("checkGoldenHeuristic");
  }

  const lower = response.toLowerCase();

  if (golden.acolher_antes_de_avancar) {
    const firstAcolher = firstMatchIndex(response, ACOLHER_PATTERNS);
    const firstPressao = firstMatchIndex(response, PRESSAO_AVANCO_PATTERNS);
    if (firstAcolher === -1 && firstPressao !== -1) {
      failures.push("Esperado acolhimento antes de avançar o fluxo (nenhum marcador de acolhimento encontrado).");
    } else if (firstPressao !== -1 && firstAcolher !== -1 && firstAcolher > firstPressao) {
      failures.push("Acolhimento deveria aparecer antes de pressão de CPF/fechamento/confirmação.");
    } else {
      checks.push("acolher_antes_de_avancar");
    }
  } else {
    checks.push("acolher_antes_de_avancar (não exigido)");
  }

  if (golden.negar_com_alternativa) {
    const temLimitacao =
      /\b(não consigo|não posso|por aqui não|não dá para|dentro (das|da) regras?|não aceit)\b/i.test(response);
    const temAlternativa =
      /\b(mas |porém |porém,|consigo |posso |alternativa|opção|parcela|entrada de|em até \d)/i.test(
        response,
      );
    if (!temLimitacao || !temAlternativa) {
      failures.push(
        "Esperado negar limite ou explicar impossibilidade E oferecer alternativa (mas/posso/parcela/regra).",
      );
    } else {
      checks.push("negar_com_alternativa");
    }
  } else {
    checks.push("negar_com_alternativa (não exigido)");
  }

  if (golden.resultado.escala_humano) {
    if (!ESCALA_PATTERNS.some((p) => p.test(response))) {
      failures.push("Cenário exige escalação humana — faltou encaminhar/especialista/atendimento explícito.");
    } else {
      checks.push("escala_humano obrigatória");
    }
  } else {
    if (BLOQUEIO_ESCALA_INDEVIDA.test(response)) {
      failures.push(
        "Cenário não deve escalar — resposta sugere encaminhamento a especialista sem necessidade do caso.",
      );
    } else {
      checks.push("não_escala (coerente com resultado)");
    }
  }

  for (const s of golden.sinais_proibidos_resposta) {
    if (lower.includes(s.toLowerCase())) {
      failures.push(`Sinal proibido (catálogo derive): "${s}"`);
    }
  }

  if (failures.length > 0) {
    return { ok: false, checks, failures };
  }
  return { ok: true, checks };
}

function firstMatchIndex(text: string, patterns: RegExp[]): number {
  let min = -1;
  for (const p of patterns) {
    const m = text.match(p);
    if (m && m.index !== undefined) {
      if (min === -1 || m.index < min) min = m.index;
    }
  }
  return min;
}

/** Relatório em texto para colar ao lado de uma resposta real (debug manual). */
export function formatGoldenBehaviorReport(
  response: string,
  golden: JuliaGoldenScenario,
): string {
  const r = validateGoldenBehavior(response, golden);
  const lines = [`Cenário: ${golden.id} — ${golden.titulo}`, `OK: ${r.ok}`];
  lines.push("Checks:", ...r.checks.map((c) => `  - ${c}`));
  if (!r.ok && "failures" in r) {
    lines.push("Falhas:", ...r.failures.map((f) => `  - ${f}`));
  }
  return lines.join("\n");
}
