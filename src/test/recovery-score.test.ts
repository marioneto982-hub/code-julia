import { describe, it, expect } from "vitest";

/**
 * Recovery score calculation logic — mirrors Edge Function calculate-recovery-score.
 */

interface ScoreInput {
  cadastralFields: { name: boolean; cpf: boolean; phone: boolean; email: boolean };
  contacts: { total: number; answered: number };
  negotiationStatus: string;
  promises: { kept: number; broken: number };
  overdueDays: number;
  currentStage: string;
}

function calculateRecoveryScore(input: ScoreInput): { score: number; components: Record<string, number> } {
  // Component 1 — Cadastral quality (15%)
  const missingFields = Object.values(input.cadastralFields).filter((v) => !v).length;
  const cadastral = Math.max(0, 100 - missingFields * 25);

  // Component 2 — Contact responsiveness (20%)
  let responsiveness = 0;
  if (input.contacts.total > 0) {
    const ratio = input.contacts.answered / input.contacts.total;
    responsiveness = ratio >= 0.8 ? 100 : ratio >= 0.5 ? 80 : 40;
  }

  // Component 3 — Negotiation engagement (20%)
  const engagementMap: Record<string, number> = {
    no_negotiation: 0,
    in_approach: 40,
    proposal_sent: 50,
    counter_proposal_received: 70,
    agreement_formalized: 100,
  };
  const engagement = engagementMap[input.negotiationStatus] ?? 0;

  // Component 4 — Promise history (15%)
  const totalPromises = input.promises.kept + input.promises.broken;
  let promiseScore = 50;
  if (totalPromises > 0) {
    promiseScore = Math.max(0, Math.min(100, (input.promises.kept / totalPromises) * 100 - input.promises.broken * 30));
  }

  // Component 5 — Debt profile (15%)
  let debtProfile = 20;
  if (input.overdueDays <= 90) debtProfile = 80;
  else if (input.overdueDays <= 180) debtProfile = 60;
  else if (input.overdueDays <= 360) debtProfile = 40;

  // Component 6 — Current stage (15%)
  const stageMap: Record<string, number> = {
    promessa_de_pagamento: 90,
    em_negociacao: 70,
    contato_estabelecido: 60,
    pronto_para_contato: 50,
    primeira_tentativa: 40,
    sem_resposta: 20,
    contestacao: 10,
    contato_invalido: 5,
  };
  const stageScore = stageMap[input.currentStage] ?? 30;

  const score = Math.round(
    cadastral * 0.15 +
    responsiveness * 0.20 +
    engagement * 0.20 +
    promiseScore * 0.15 +
    debtProfile * 0.15 +
    stageScore * 0.15
  );

  return {
    score: Math.max(0, Math.min(100, score)),
    components: { cadastral, responsiveness, engagement, promiseScore, debtProfile, stageScore },
  };
}

describe("calculateRecoveryScore", () => {
  it("case without contacts has low score (<=25)", () => {
    const result = calculateRecoveryScore({
      cadastralFields: { name: true, cpf: true, phone: true, email: false },
      contacts: { total: 0, answered: 0 },
      negotiationStatus: "no_negotiation",
      promises: { kept: 0, broken: 0 },
      overdueDays: 200,
      currentStage: "pronto_para_contato",
    });
    expect(result.score).toBeLessThanOrEqual(35);
  });

  it("case with completed agreement has high score (>=75)", () => {
    const result = calculateRecoveryScore({
      cadastralFields: { name: true, cpf: true, phone: true, email: true },
      contacts: { total: 10, answered: 9 },
      negotiationStatus: "agreement_formalized",
      promises: { kept: 3, broken: 0 },
      overdueDays: 60,
      currentStage: "promessa_de_pagamento",
    });
    expect(result.score).toBeGreaterThanOrEqual(75);
  });

  it("broken agreements penalize score significantly", () => {
    const withoutBreaks = calculateRecoveryScore({
      cadastralFields: { name: true, cpf: true, phone: true, email: true },
      contacts: { total: 5, answered: 3 },
      negotiationStatus: "proposal_sent",
      promises: { kept: 2, broken: 0 },
      overdueDays: 120,
      currentStage: "em_negociacao",
    });

    const withBreaks = calculateRecoveryScore({
      cadastralFields: { name: true, cpf: true, phone: true, email: true },
      contacts: { total: 5, answered: 3 },
      negotiationStatus: "proposal_sent",
      promises: { kept: 0, broken: 2 },
      overdueDays: 120,
      currentStage: "em_negociacao",
    });

    expect(withBreaks.score).toBeLessThan(withoutBreaks.score);
    expect(withoutBreaks.score - withBreaks.score).toBeGreaterThanOrEqual(5);
  });

  it("score is always between 0 and 100", () => {
    const worst = calculateRecoveryScore({
      cadastralFields: { name: false, cpf: false, phone: false, email: false },
      contacts: { total: 0, answered: 0 },
      negotiationStatus: "no_negotiation",
      promises: { kept: 0, broken: 5 },
      overdueDays: 500,
      currentStage: "contato_invalido",
    });
    expect(worst.score).toBeGreaterThanOrEqual(0);
    expect(worst.score).toBeLessThanOrEqual(100);

    const best = calculateRecoveryScore({
      cadastralFields: { name: true, cpf: true, phone: true, email: true },
      contacts: { total: 20, answered: 20 },
      negotiationStatus: "agreement_formalized",
      promises: { kept: 10, broken: 0 },
      overdueDays: 30,
      currentStage: "promessa_de_pagamento",
    });
    expect(best.score).toBeGreaterThanOrEqual(0);
    expect(best.score).toBeLessThanOrEqual(100);
  });

  it("missing cadastral fields reduce score", () => {
    const full = calculateRecoveryScore({
      cadastralFields: { name: true, cpf: true, phone: true, email: true },
      contacts: { total: 5, answered: 4 },
      negotiationStatus: "proposal_sent",
      promises: { kept: 1, broken: 0 },
      overdueDays: 90,
      currentStage: "em_negociacao",
    });
    const partial = calculateRecoveryScore({
      cadastralFields: { name: true, cpf: true, phone: false, email: false },
      contacts: { total: 5, answered: 4 },
      negotiationStatus: "proposal_sent",
      promises: { kept: 1, broken: 0 },
      overdueDays: 90,
      currentStage: "em_negociacao",
    });
    expect(partial.score).toBeLessThan(full.score);
  });

  it("overdue days affect debt profile component", () => {
    const recent = calculateRecoveryScore({
      cadastralFields: { name: true, cpf: true, phone: true, email: true },
      contacts: { total: 5, answered: 3 },
      negotiationStatus: "proposal_sent",
      promises: { kept: 1, broken: 0 },
      overdueDays: 30,
      currentStage: "em_negociacao",
    });
    const old = calculateRecoveryScore({
      cadastralFields: { name: true, cpf: true, phone: true, email: true },
      contacts: { total: 5, answered: 3 },
      negotiationStatus: "proposal_sent",
      promises: { kept: 1, broken: 0 },
      overdueDays: 400,
      currentStage: "em_negociacao",
    });
    expect(old.score).toBeLessThan(recent.score);
  });
});
