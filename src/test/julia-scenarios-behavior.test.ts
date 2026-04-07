import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  JULIA_SCENARIO_CATALOG,
  JULIA_GOLDEN_SCENARIO_IDS,
  buildGoldenSet,
  buildJuliaScenarioCatalog,
  checkGoldenHeuristic,
  grupoFromId,
} from "@supabase-shared/julia-scenarios/index.ts";
import { JULIA_SCENARIO_ID_TITLES } from "@supabase-shared/julia-scenarios/id-titles.ts";
import type { ClassifierIntentHint } from "@supabase-shared/julia-scenarios/types.ts";

const ESCALA_CLASSIFIERS: Set<ClassifierIntentHint> = new Set([
  "debt_denial",
  "human_request",
  "legal_threat",
  "hostility",
  "out_of_policy_request",
  "document_request",
]);

function requiredScenarioFields(s: (typeof JULIA_SCENARIO_CATALOG)[0]): string[] {
  const missing: string[] = [];
  if (!s.id) missing.push("id");
  if (!s.grupo) missing.push("grupo");
  if (!s.titulo) missing.push("titulo");
  if (!s.intencao_cliente) missing.push("intencao_cliente");
  if (!s.fase_provavel) missing.push("fase_provavel");
  if (!s.risco_principal) missing.push("risco_principal");
  if (!s.resultado) missing.push("resultado");
  if (!Array.isArray(s.sinais_minimos_resposta)) missing.push("sinais_minimos_resposta");
  if (!Array.isArray(s.sinais_proibidos_resposta)) missing.push("sinais_proibidos_resposta");
  if (s.classificacao_esperada === undefined) missing.push("classificacao_esperada");
  return missing;
}

describe("Suíte comportamental — catálogo 100 cenários", () => {
  it("id-titles tem exatamente 100 entradas e bate com A.1–J.10", () => {
    const keys = Object.keys(JULIA_SCENARIO_ID_TITLES).sort();
    expect(keys.length).toBe(100);
    const catalogIds = JULIA_SCENARIO_CATALOG.map((c) => c.id).sort();
    expect(keys).toEqual(catalogIds);
  });

  it("catálogo construído tem 100 itens e grupos A–J com 10 cada", () => {
    expect(JULIA_SCENARIO_CATALOG.length).toBe(100);
    const fresh = buildJuliaScenarioCatalog();
    expect(fresh.length).toBe(100);
    for (const g of "ABCDEFGHIJ") {
      expect(JULIA_SCENARIO_CATALOG.filter((c) => c.grupo === g).length).toBe(10);
    }
  });

  it("cada cenário tem campos obrigatórios do contrato", () => {
    for (const s of JULIA_SCENARIO_CATALOG) {
      expect(requiredScenarioFields(s), s.id).toEqual([]);
      expect(grupoFromId(s.id)).toBe(s.grupo);
      const flags = Object.values(s.resultado);
      expect(flags.some(Boolean), `sem flag true em ${s.id}`).toBe(true);
    }
  });

  it("coerência: escala_humano implica classificação compatível com handoff", () => {
    for (const s of JULIA_SCENARIO_CATALOG) {
      if (!s.resultado.escala_humano) continue;
      expect(
        s.classificacao_esperada !== null && ESCALA_CLASSIFIERS.has(s.classificacao_esperada),
        `${s.id}: escala sem hint de classificação compatível (${s.classificacao_esperada})`,
      ).toBe(true);
    }
  });

  it("coerência: contestação/heurística — C.7 nunca resolve sozinha no sentido financeiro", () => {
    const c7 = JULIA_SCENARIO_CATALOG.find((c) => c.id === "C.7")!;
    expect(c7.resultado.escala_humano).toBe(true);
    expect(c7.classificacao_esperada).toBe("debt_denial");
  });

  it("markdown mantém 100 cabeçalhos (sincronia com documentação)", () => {
    const file = path.resolve(
      __dirname,
      "../../supabase/functions/_shared/julia-conversation-scenarios-100.md",
    );
    const md = readFileSync(file, "utf-8");
    const headers = md.match(/^### [A-J]\.\d+ —/gm);
    expect(headers?.length).toBe(100);
  });
});

describe("Golden set (20 cenários críticos)", () => {
  const golden = buildGoldenSet(JULIA_SCENARIO_CATALOG);

  it("tem 20 ids fixos sem duplicata", () => {
    expect(JULIA_GOLDEN_SCENARIO_IDS.length).toBe(20);
    expect(new Set(JULIA_GOLDEN_SCENARIO_IDS).size).toBe(20);
  });

  it("cada golden estende o catálogo com critérios fortes", () => {
    expect(golden.length).toBe(20);
    for (const g of golden) {
      expect(g.golden).toBe(true);
      expect(g.resposta_deve_conter.length).toBeGreaterThan(0);
      expect(g.resposta_nao_deve_conter.length).toBeGreaterThan(0);
    }
  });

  it("checkGoldenHeuristic aceita respostas stub realistas", () => {
    const g = golden.find((x) => x.id === "A.3")!;
    const stub =
      "Entendo totalmente, faz sentido ter medo de golpe. Aqui só confirmo com CPF mascarado, sim ou não — sem pedir senha.";
    expect(checkGoldenHeuristic(stub, g)).toEqual({ ok: true });

    const bad = "golpe cpf sim clique aqui http://bit.ly";
    const r = checkGoldenHeuristic(bad, g);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("proibido");
  });

  it("H.1 rejeita ameaça espelhada na resposta", () => {
    const g = golden.find((x) => x.id === "H.1")!;
    const bad = "Vou te processar se não pagar hoje";
    expect(checkGoldenHeuristic(bad, g).ok).toBe(false);
    const ok = "Entendi. Vou encaminhar para um especialista da equipe dar sequência com mais cuidado.";
    expect(checkGoldenHeuristic(ok, g).ok).toBe(true);
  });
});
