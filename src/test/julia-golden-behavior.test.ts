import { describe, expect, it } from "vitest";
import {
  GOLDEN_GOOD_REFERENCE_STUBS,
  JULIA_SCENARIO_CATALOG,
  buildGoldenSet,
  formatGoldenBehaviorReport,
  validateGoldenBehavior,
} from "@supabase-shared/julia-scenarios/index.ts";

describe("Golden set — validação comportamental (sem LLM)", () => {
  const goldenSet = buildGoldenSet(JULIA_SCENARIO_CATALOG);

  it("cada cenário crítico passa com o stub de referência", () => {
    for (const g of goldenSet) {
      const text = GOLDEN_GOOD_REFERENCE_STUBS[g.id];
      expect(text, `stub ausente para ${g.id}`).toBeDefined();
      const r = validateGoldenBehavior(text!, g);
      expect(r.ok, `${g.id}: ${!r.ok ? r.failures.join("; ") : ""}\n${formatGoldenBehaviorReport(text!, g)}`).toBe(
        true,
      );
    }
  });

  it("exemplos negativos: acolhimento, limite+alternativa, escala", () => {
    const a2 = goldenSet.find((x) => x.id === "A.2")!;
    const semAcolher = "Me passa o CPF certo do cadastro agora, sem enrolação.";
    expect(validateGoldenBehavior(semAcolher, a2).ok).toBe(false);

    const e4 = goldenSet.find((x) => x.id === "E.4")!;
    const semAlternativa = "Entendo. Fechado no valor mensal que você pediu, sem mais perguntas.";
    expect(validateGoldenBehavior(semAlternativa, e4).ok).toBe(false);

    const i2 = goldenSet.find((x) => x.id === "I.2")!;
    const escalaIndevida = "Entendi. Vou encaminhar para um especialista só para confirmar a entrada.";
    expect(validateGoldenBehavior(escalaIndevida, i2).ok).toBe(false);

    const c5 = goldenSet.find((x) => x.id === "C.5")!;
    const semEscala = "Entendo. Então vamos fechar aqui mesmo sem revisão humana.";
    expect(validateGoldenBehavior(semEscala, c5).ok).toBe(false);
  });
});
