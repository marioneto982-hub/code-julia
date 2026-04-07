import { describe, expect, it } from "vitest";
import {
  addCalendarDaysYmd,
  centsToAmountNumber,
  parseMoneyStringToCents,
  splitTotalCentsAcrossInstallments,
} from "./useCaseCharges";

describe("Gestão de Cobranças — parcelado (valor total, 30 dias corridos)", () => {
  it("cenário 1: total 750 · 5 parcelas · 1ª data 2026-05-10", () => {
    const total = parseMoneyStringToCents("750");
    expect(total.ok).toBe(true);
    if (!total.ok) return;
    expect(total.cents).toBe(75000);

    const parts = splitTotalCentsAcrossInstallments(total.cents, 5);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(75000);
    expect(parts.every((c) => c === 15000)).toBe(true);

    const first = "2026-05-10";
    const dates = [0, 1, 2, 3, 4].map((i) => addCalendarDaysYmd(first, i * 30));
    expect(dates).toEqual(["2026-05-10", "2026-06-09", "2026-07-09", "2026-08-08", "2026-09-07"]);
  });

  it("cenário 2: total 100 · 3 parcelas · soma em centavos = 10_000", () => {
    const total = parseMoneyStringToCents("100");
    expect(total.ok).toBe(true);
    if (!total.ok) return;

    const parts = splitTotalCentsAcrossInstallments(total.cents, 3);
    expect(parts).toEqual([3334, 3333, 3333]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(10000);

    const asCentsAgain = parts.map((c) => Math.round(centsToAmountNumber(c) * 100));
    expect(asCentsAgain.reduce((a, b) => a + b, 0)).toBe(10000);
  });

  it("cenário 3: valor vazio ou inválido — mensagem explícita", () => {
    const empty = parseMoneyStringToCents("");
    expect(empty.ok).toBe(false);
    if (empty.ok) return;
    expect((empty as any).message.length).toBeGreaterThan(0);

    const bad = parseMoneyStringToCents("x");
    expect(bad.ok).toBe(false);

    const zero = parseMoneyStringToCents("0");
    expect(zero.ok).toBe(false);
  });
});
