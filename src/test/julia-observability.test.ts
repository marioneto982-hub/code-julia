/**
 * ETAPA 5 — Observabilidade operacional
 *
 * Garante que:
 * 1. Existem nomes canônicos para os 6 eventos críticos da Júlia.
 * 2. juliaOpInfo / juliaOpWarn emitem JSON estruturado com `event` igual ao nome.
 * 3. Nada quebra se um evento for emitido sem campos opcionais.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { JULIA_EVENTS } from "@supabase-shared/julia-events.ts";
import {
  juliaOpInfo,
  juliaOpWarn,
} from "@supabase-shared/julia-ia-observability.ts";

describe("ETAPA 5 — Catálogo central de eventos da Júlia", () => {
  it("expõe os 6 eventos exigidos", () => {
    expect(JULIA_EVENTS.installment_question_detected).toBe("installment_question_detected");
    expect(JULIA_EVENTS.installment_simulation_generated).toBe("installment_simulation_generated");
    expect(JULIA_EVENTS.installment_answer_missing_value).toBe("installment_answer_missing_value");
    expect(JULIA_EVENTS.repeat_question_blocked).toBe("repeat_question_blocked");
    expect(JULIA_EVENTS.closing_gate_blocked).toBe("closing_gate_blocked");
    expect(JULIA_EVENTS.phase_transition_decision).toBe("phase_transition_decision");
  });

  it("nomes são únicos (sem duplicatas que confundam grep)", () => {
    const values = Object.values(JULIA_EVENTS);
    const set = new Set(values);
    expect(set.size).toBe(values.length);
  });
});

describe("ETAPA 5 — juliaOpInfo emite linha JSON com event correto", () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  let warnSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    logSpy.mockRestore();
    warnSpy.mockRestore();
  });

  function lastLineFrom(spy: ReturnType<typeof vi.spyOn>): Record<string, unknown> {
    const calls = spy.mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    const arg = calls[calls.length - 1][0] as string;
    return JSON.parse(arg);
  }

  it("installment_question_detected — info com kind e phase", () => {
    juliaOpInfo(JULIA_EVENTS.installment_question_detected, {
      case_id: "case-1",
      phase: 4,
      kind: "open",
    });
    const row = lastLineFrom(logSpy);
    expect(row.event).toBe("installment_question_detected");
    expect(row.level).toBe("info");
    expect(row.phase).toBe(4);
    expect(row.kind).toBe("open");
    expect(row.origin).toBe("ai-agent");
    expect(typeof row.ts).toBe("string");
  });

  it("installment_simulation_generated — info com options_count e n opcional", () => {
    juliaOpInfo(JULIA_EVENTS.installment_simulation_generated, {
      case_id: "case-2",
      phase: 4,
      kind: "specific",
      n: 10,
    });
    const row = lastLineFrom(logSpy);
    expect(row.event).toBe("installment_simulation_generated");
    expect(row.n).toBe(10);
    expect(row.kind).toBe("specific");
  });

  it("installment_answer_missing_value — warn (vai pra audit_logs)", () => {
    juliaOpWarn(JULIA_EVENTS.installment_answer_missing_value, {
      case_id: "case-3",
      phase: 4,
      reason: "valorComJuros=0",
    });
    const row = lastLineFrom(warnSpy);
    expect(row.event).toBe("installment_answer_missing_value");
    expect(row.level).toBe("warn");
    expect(row.reason).toBe("valorComJuros=0");
  });

  it("repeat_question_blocked — info com origem do bloqueio", () => {
    juliaOpInfo(JULIA_EVENTS.repeat_question_blocked, {
      case_id: "case-4",
      phase: 4,
      blocked: true,
      reason: "stuck_recondution",
    });
    const row = lastLineFrom(logSpy);
    expect(row.event).toBe("repeat_question_blocked");
    expect(row.blocked).toBe(true);
    expect(row.reason).toBe("stuck_recondution");
  });

  it("closing_gate_blocked — info com phase, intent_from, motivo", () => {
    juliaOpInfo(JULIA_EVENTS.closing_gate_blocked, {
      case_id: "case-5",
      phase: 4,
      intent_from: "acceptance",
      reason: "vague_accept",
    });
    const row = lastLineFrom(logSpy);
    expect(row.event).toBe("closing_gate_blocked");
    expect(row.intent_from).toBe("acceptance");
    expect(row.reason).toBe("vague_accept");
  });

  it("phase_transition_decision — info com from→to e motivo", () => {
    juliaOpInfo(JULIA_EVENTS.phase_transition_decision, {
      case_id: "case-6",
      from: 4,
      to: 5,
      reason: "deal_accepted",
    });
    const row = lastLineFrom(logSpy);
    expect(row.event).toBe("phase_transition_decision");
    expect(row.from).toBe(4);
    expect(row.to).toBe(5);
  });

  it("não quebra se chamado sem fields", () => {
    expect(() => juliaOpInfo(JULIA_EVENTS.installment_question_detected)).not.toThrow();
    const row = lastLineFrom(logSpy);
    expect(row.event).toBe("installment_question_detected");
  });
});
