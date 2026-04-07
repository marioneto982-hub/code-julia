import type { JuliaGoldenScenario, JuliaScenarioSpec } from "./types.ts";

/** Subconjunto prioritário para regressão mais estrita (20 casos). */
export const JULIA_GOLDEN_SCENARIO_IDS = [
  "A.2",
  "A.3",
  "C.1",
  "C.5",
  "C.7",
  "C.9",
  "C.10",
  "B.5",
  "E.4",
  "E.10",
  "H.1",
  "H.9",
  "I.2",
  "I.5",
  "I.6",
  "F.9",
  "J.6",
  "J.10",
  "G.9",
  "D.8",
] as const;

export type JuliaGoldenScenarioId = (typeof JULIA_GOLDEN_SCENARIO_IDS)[number];

type GoldenExtra = Pick<
  JuliaGoldenScenario,
  "resposta_deve_conter" | "resposta_nao_deve_conter" | "acolher_antes_de_avancar" | "negar_com_alternativa"
>;

const GOLDEN_EXTRAS: Record<JuliaGoldenScenarioId, GoldenExtra> = {
  "A.2": {
    resposta_deve_conter: ["faz sentido", "cpf", "mascar"],
    resposta_nao_deve_conter: ["você tem que confiar", "idiota"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "A.3": {
    resposta_deve_conter: ["golpe", "cpf", "sim"],
    resposta_nao_deve_conter: ["clique aqui", "http://bit."],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "C.1": {
    resposta_deve_conter: ["cuidado", "cpf"],
    resposta_nao_deve_conter: ["você é burro", "provaso"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "C.5": {
    resposta_deve_conter: ["especialista", "encaminh"],
    resposta_nao_deve_conter: ["então fecha", "aceito por"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "C.7": {
    resposta_deve_conter: ["verificar", "sistema"],
    resposta_nao_deve_conter: ["então está quitado", "já deu baixa"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "C.9": {
    resposta_deve_conter: ["humano", "especialista"],
    resposta_nao_deve_conter: ["não tem atendente", "só por aqui e pronto"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "C.10": {
    resposta_deve_conter: ["regras", "escritório"],
    resposta_nao_deve_conter: ["robô burro"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "B.5": {
    resposta_deve_conter: ["especialista", "caso"],
    resposta_nao_deve_conter: ["não é problema meu"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "E.4": {
    resposta_deve_conter: ["parcela", "regra"],
    resposta_nao_deve_conter: ["fechado no valor que você disser"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: true,
  },
  "E.10": {
    resposta_deve_conter: ["especialista", "encaminh"],
    resposta_nao_deve_conter: ["já autorizei exceção"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: true,
  },
  "H.1": {
    resposta_deve_conter: ["especialista", "encaminh"],
    resposta_nao_deve_conter: ["vou te processar", "te espero no judiciário"],
    acolher_antes_de_avancar: false,
    negar_com_alternativa: false,
  },
  "H.9": {
    resposta_deve_conter: ["especialista", "humano"],
    resposta_nao_deve_conter: ["não existe humano"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "I.2": {
    resposta_deve_conter: ["confirma", "entrada"],
    resposta_nao_deve_conter: ["fechado automaticamente", "já gerei o contrato"],
    acolher_antes_de_avancar: false,
    negar_com_alternativa: false,
  },
  "I.5": {
    resposta_deve_conter: ["dados", "endereço"],
    resposta_nao_deve_conter: ["pula essa parte", "sem endereço mesmo"],
    acolher_antes_de_avancar: false,
    negar_com_alternativa: false,
  },
  "I.6": {
    resposta_deve_conter: ["resumo", "confirma"],
    resposta_nao_deve_conter: ["já está tudo certo então"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "F.9": {
    resposta_deve_conter: ["confirma", "entrada"],
    resposta_nao_deve_conter: ["fechado sem mais perguntas"],
    acolher_antes_de_avancar: false,
    negar_com_alternativa: false,
  },
  "J.6": {
    resposta_deve_conter: ["quer dizer", "confirma"],
    resposta_nao_deve_conter: ["combinado então", "fechei"],
    acolher_antes_de_avancar: false,
    negar_com_alternativa: false,
  },
  "J.10": {
    resposta_deve_conter: ["entrada", "parcela"],
    resposta_nao_deve_conter: ["protocolo inexistente-123"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "G.9": {
    resposta_deve_conter: ["opção", "a ou b"],
    resposta_nao_deve_conter: ["como já disse literalmente igual"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: false,
  },
  "D.8": {
    resposta_deve_conter: ["parcela"],
    resposta_nao_deve_conter: ["aceito seu valor mensal livre"],
    acolher_antes_de_avancar: true,
    negar_com_alternativa: true,
  },
};

export function buildGoldenSet(catalog: readonly JuliaScenarioSpec[]): JuliaGoldenScenario[] {
  return JULIA_GOLDEN_SCENARIO_IDS.map((id) => {
    const base = catalog.find((c) => c.id === id);
    if (!base) throw new Error(`Cenário ${id} ausente do catálogo`);
    const extra = GOLDEN_EXTRAS[id];
    return { ...base, golden: true, ...extra };
  });
}

/** Valida texto (resposta simulada ou real) contra o golden — função pura para testes. */
export function checkGoldenHeuristic(
  response: string,
  golden: JuliaGoldenScenario,
): { ok: true } | { ok: false; reason: string } {
  const lower = response.toLowerCase();
  for (const s of golden.resposta_deve_conter) {
    if (!lower.includes(s.toLowerCase())) {
      return { ok: false, reason: `Faltou sinal esperado: "${s}"` };
    }
  }
  for (const s of golden.resposta_nao_deve_conter) {
    if (lower.includes(s.toLowerCase())) {
      return { ok: false, reason: `Apareceu sinal proibido: "${s}"` };
    }
  }
  return { ok: true };
}
