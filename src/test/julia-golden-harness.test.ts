import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  GOLDEN_GOOD_REFERENCE_STUBS,
} from "@supabase-shared/julia-scenarios/index.ts";
import {
  formatHarnessReport,
  parseHarnessJson,
  parseHarnessJsonl,
  runHarnessBatch,
  runHarnessItem,
  summarizeHarnessBatch,
} from "@/tools/julia-golden-harness.ts";

const fixture = (name: string) =>
  path.resolve(__dirname, "fixtures/julia-golden-harness", name);

describe("harness Julia × Golden (offline)", () => {
  it("cenário válido que passa (stub A.3)", () => {
    const text = GOLDEN_GOOD_REFERENCE_STUBS["A.3"];
    const r = runHarnessItem({ scenario_id: "A.3", response_text: text });
    expect(r.ok).toBe(true);
    expect(r.failures).toEqual([]);
    expect(r.golden?.id).toBe("A.3");
    expect(formatHarnessReport(r)).toContain("PASSOU");
  });

  it("cenário válido que falha (A.2 sem acolhimento)", () => {
    const r = runHarnessItem({
      scenario_id: "A.2",
      response_text: "Me passa o CPF certo do cadastro agora, sem enrolação.",
    });
    expect(r.ok).toBe(false);
    expect(r.failures.length).toBeGreaterThan(0);
    expect(formatHarnessReport(r)).toContain("FALHOU");
  });

  it("scenario_id inexistente no golden set", () => {
    const r = runHarnessItem({ scenario_id: "Z.99", response_text: "teste" });
    expect(r.ok).toBe(false);
    expect(r.golden).toBeNull();
    expect(r.failures[0]).toMatch(/não está no golden set/i);
  });

  it("parse JSONL + lote com múltiplas respostas e resumo", () => {
    const raw = readFileSync(fixture("batch-sample.jsonl"), "utf-8");
    const items = parseHarnessJsonl(raw);
    expect(items).toHaveLength(3);
    const results = runHarnessBatch(items);
    const summary = summarizeHarnessBatch(results);
    expect(summary.total).toBe(3);
    expect(summary.passed).toBe(1);
    expect(summary.failed).toBe(2);
    expect(Object.keys(summary.failureReasonCounts).length).toBeGreaterThan(0);
  });

  it("parse JSON (array em items) + lote", () => {
    const raw = readFileSync(fixture("batch-sample.json"), "utf-8");
    const items = parseHarnessJson(raw);
    expect(items).toHaveLength(2);
    const results = runHarnessBatch(items);
    expect(results[0].ok).toBe(true);
    expect(results[1].ok).toBe(false);
  });

  it("JSONL inválido lança erro claro", () => {
    expect(() => parseHarnessJsonl("{not json\n")).toThrow(/linha 1/i);
  });
});
