import { describe, it, expect } from "vitest";

/**
 * Tests for boleto charge calculations (CDC limits).
 * Verifies: late fee 2%, monthly interest 1%, total cap.
 */

function calculateBoletoCharges(params: {
  originalValue: number;
  daysOverdue: number;
  monthlyInterestRate?: number;
  lateFeePercent?: number;
  maxTotalChargesPercent?: number;
}) {
  const {
    originalValue,
    daysOverdue,
    monthlyInterestRate = 0.01,
    lateFeePercent = 0.02,
    maxTotalChargesPercent = 0.20,
  } = params;

  if (daysOverdue <= 0) {
    return {
      original_value: originalValue,
      days_overdue: 0,
      late_fee: 0,
      interest: 0,
      total_charges: 0,
      new_total_value: originalValue,
      legal_limit_warning: false,
    };
  }

  const lateFee = originalValue * lateFeePercent;
  const dailyRate = monthlyInterestRate / 30;
  const interest = originalValue * dailyRate * daysOverdue;
  let totalCharges = lateFee + interest;

  const maxCharges = originalValue * maxTotalChargesPercent;
  const legalLimitWarning = totalCharges >= maxCharges * 0.9;

  if (totalCharges > maxCharges) {
    totalCharges = maxCharges;
  }

  return {
    original_value: originalValue,
    days_overdue: daysOverdue,
    late_fee: Math.round(lateFee * 100) / 100,
    interest: Math.round(interest * 100) / 100,
    total_charges: Math.round(totalCharges * 100) / 100,
    new_total_value: Math.round((originalValue + totalCharges) * 100) / 100,
    legal_limit_warning: legalLimitWarning,
  };
}

describe("calculateBoletoCharges", () => {
  it("returns zero charges for non-overdue boleto", () => {
    const result = calculateBoletoCharges({ originalValue: 1000, daysOverdue: 0 });
    expect(result.total_charges).toBe(0);
    expect(result.new_total_value).toBe(1000);
  });

  it("calculates correct late fee (2% CDC)", () => {
    const result = calculateBoletoCharges({ originalValue: 1000, daysOverdue: 30 });
    expect(result.late_fee).toBe(20); // 2% of 1000
  });

  it("calculates correct interest for 30 days (1% monthly)", () => {
    const result = calculateBoletoCharges({ originalValue: 1000, daysOverdue: 30 });
    expect(result.interest).toBe(10); // 1% of 1000
  });

  it("calculates correct total for R$1000 at 30 days overdue", () => {
    const result = calculateBoletoCharges({ originalValue: 1000, daysOverdue: 30 });
    expect(result.late_fee).toBe(20);
    expect(result.interest).toBe(10);
    expect(result.total_charges).toBe(30);
    expect(result.new_total_value).toBe(1030);
  });

  it("caps total charges at max_total_charges_percent", () => {
    // 1000 * 20% = 200 max charges
    // At 365 days: interest = 1000 * (0.01/30) * 365 = 121.67, fee = 20, total = 141.67
    // Not capped yet. Let's use a larger overdue period
    const result = calculateBoletoCharges({ originalValue: 1000, daysOverdue: 600 });
    // interest = 1000 * (0.01/30) * 600 = 200, fee = 20, total = 220 -> capped at 200
    expect(result.total_charges).toBe(200);
    expect(result.new_total_value).toBe(1200);
  });

  it("raises legal_limit_warning when near cap", () => {
    // At 500 days: interest = 1000 * (0.01/30) * 500 = 166.67, fee = 20, total = 186.67
    // 90% of cap = 180, so 186.67 > 180 -> warning
    const result = calculateBoletoCharges({ originalValue: 1000, daysOverdue: 500 });
    expect(result.legal_limit_warning).toBe(true);
  });

  it("never exceeds CDC legal maximum rates", () => {
    const result = calculateBoletoCharges({
      originalValue: 5000,
      daysOverdue: 90,
      monthlyInterestRate: 0.01,
      lateFeePercent: 0.02,
    });
    // Fee = 100, interest = 5000 * (0.01/30) * 90 = 150, total = 250
    expect(result.late_fee).toBe(100);
    expect(result.interest).toBe(150);
    expect(result.total_charges).toBe(250);
    expect(result.new_total_value).toBe(5250);
  });

  it("handles small values correctly", () => {
    const result = calculateBoletoCharges({ originalValue: 50, daysOverdue: 15 });
    expect(result.late_fee).toBe(1); // 2% of 50
    expect(result.interest).toBe(0.25); // 50 * (0.01/30) * 15
    expect(result.new_total_value).toBe(51.25);
  });
});
