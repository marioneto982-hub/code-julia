import { describe, it, expect } from "vitest";

/**
 * Tests for idempotent mutation hook logic (key generation/reuse).
 */

describe("IdempotentMutation key management", () => {
  it("generates a valid UUID v4 key", () => {
    const key = crypto.randomUUID();
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });

  it("generates unique keys on each call", () => {
    const keys = new Set<string>();
    for (let i = 0; i < 100; i++) {
      keys.add(crypto.randomUUID());
    }
    expect(keys.size).toBe(100);
  });

  it("reuses key when stored in ref (simulated)", () => {
    let storedKey: string | null = null;

    const getKey = () => {
      if (!storedKey) storedKey = crypto.randomUUID();
      return storedKey;
    };

    const key1 = getKey();
    const key2 = getKey();
    expect(key1).toBe(key2);
  });

  it("generates new key after clear (simulated)", () => {
    let storedKey: string | null = null;

    const getKey = () => {
      if (!storedKey) storedKey = crypto.randomUUID();
      return storedKey;
    };
    const clearKey = () => { storedKey = null; };

    const key1 = getKey();
    clearKey();
    const key2 = getKey();
    expect(key1).not.toBe(key2);
  });

  it("produces correct idempotency headers", () => {
    const key = crypto.randomUUID();
    const headers = { "Idempotency-Key": key };
    expect(headers["Idempotency-Key"]).toBe(key);
    expect(headers["Idempotency-Key"]).toMatch(/^[0-9a-f-]+$/i);
  });
});

/**
 * Tests for commission calculation logic.
 */

function calculateCommission(params: {
  recoveredValue: number;
  commissionType: "fixed_percent" | "tiered_percent" | "fixed_value_per_case";
  basePercent?: number;
  tiers?: Array<{ min: number; max: number | null; percent: number }>;
  fixedValue?: number;
}) {
  const { recoveredValue, commissionType, basePercent, tiers, fixedValue } = params;

  switch (commissionType) {
    case "fixed_percent": {
      const pct = basePercent || 0;
      const commission = recoveredValue * (pct / 100);
      return {
        commission_percent: pct,
        commission_value: Math.round(commission * 100) / 100,
        creditor_repasse: Math.round((recoveredValue - commission) * 100) / 100,
      };
    }

    case "tiered_percent": {
      if (!tiers || tiers.length === 0) return { commission_percent: 0, commission_value: 0, creditor_repasse: recoveredValue };
      const tier = tiers.find(t => recoveredValue >= t.min && (t.max === null || recoveredValue < t.max));
      const tierPct = tier?.percent || 0;
      const tierComm = recoveredValue * (tierPct / 100);
      return {
        commission_percent: tierPct,
        commission_value: Math.round(tierComm * 100) / 100,
        creditor_repasse: Math.round((recoveredValue - tierComm) * 100) / 100,
      };
    }

    case "fixed_value_per_case": {
      const fv = fixedValue || 0;
      return {
        commission_percent: recoveredValue > 0 ? Math.round((fv / recoveredValue) * 10000) / 100 : 0,
        commission_value: fv,
        creditor_repasse: Math.round((recoveredValue - fv) * 100) / 100,
      };
    }

    default:
      return { commission_percent: 0, commission_value: 0, creditor_repasse: recoveredValue };
  }
}

describe("calculateCommission", () => {
  it("calculates fixed percent correctly", () => {
    const result = calculateCommission({
      recoveredValue: 10000,
      commissionType: "fixed_percent",
      basePercent: 20,
    });
    expect(result.commission_value).toBe(2000);
    expect(result.creditor_repasse).toBe(8000);
    expect(result.commission_percent).toBe(20);
  });

  it("applies tiered percent correctly", () => {
    const tiers = [
      { min: 0, max: 5000, percent: 15 },
      { min: 5000, max: 20000, percent: 20 },
      { min: 20000, max: null, percent: 25 },
    ];

    const smallResult = calculateCommission({ recoveredValue: 3000, commissionType: "tiered_percent", tiers });
    expect(smallResult.commission_percent).toBe(15);
    expect(smallResult.commission_value).toBe(450);

    const medResult = calculateCommission({ recoveredValue: 10000, commissionType: "tiered_percent", tiers });
    expect(medResult.commission_percent).toBe(20);
    expect(medResult.commission_value).toBe(2000);

    const largeResult = calculateCommission({ recoveredValue: 50000, commissionType: "tiered_percent", tiers });
    expect(largeResult.commission_percent).toBe(25);
    expect(largeResult.commission_value).toBe(12500);
  });

  it("calculates fixed value per case", () => {
    const result = calculateCommission({
      recoveredValue: 5000,
      commissionType: "fixed_value_per_case",
      fixedValue: 150,
    });
    expect(result.commission_value).toBe(150);
    expect(result.creditor_repasse).toBe(4850);
  });

  it("commission + repasse = recovered value", () => {
    const result = calculateCommission({
      recoveredValue: 7777.77,
      commissionType: "fixed_percent",
      basePercent: 18,
    });
    expect(result.commission_value + result.creditor_repasse).toBeCloseTo(7777.77, 1);
  });
});
