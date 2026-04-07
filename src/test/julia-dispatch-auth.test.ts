import { describe, it, expect } from "vitest";
import {
  humanizeJuliaDispatchError,
  humanizeJuliaBusinessFailure,
  isJuliaEnvelopeFailure,
  parseAiAgentResponseBody,
} from "@/lib/julia/aiAgentContract";
import { canPerformAction, type AppRole } from "@/lib/permissions";

describe("Julia dispatch auth — frontend error mapping", () => {
  it("maps unauthorized_role error to user-friendly message", () => {
    const msg = humanizeJuliaDispatchError("unauthorized_role");
    expect(msg).toContain("permissão");
  });

  it("maps cross_tenant_forbidden to user-friendly message", () => {
    const msg = humanizeJuliaDispatchError("cross_tenant_forbidden");
    expect(msg).toContain("escritório");
  });

  it("maps empty error with 401 status to auth message", () => {
    const msg = humanizeJuliaDispatchError(null, 401);
    expect(msg).toContain("autorização");
  });

  it("maps network error to connectivity message", () => {
    const msg = humanizeJuliaDispatchError("Failed to fetch");
    expect(msg).toContain("Rede");
  });

  it("maps non-2xx edge function error", () => {
    const msg = humanizeJuliaDispatchError("Edge Function returned a non-2xx status code");
    expect(msg).toContain("erro");
  });

  it("passes through unknown error message as-is", () => {
    const msg = humanizeJuliaDispatchError("some unknown error");
    expect(msg).toBe("some unknown error");
  });
});

describe("Julia dispatch auth — envelope parsing", () => {
  it("detects unauthorized envelope as failure", () => {
    const body = parseAiAgentResponseBody({
      ok: false,
      error: "unauthorized",
      message: "Chamada não autorizada.",
    });
    expect(isJuliaEnvelopeFailure(body)).toBe(true);
  });

  it("detects unauthorized_role envelope as failure", () => {
    const body = parseAiAgentResponseBody({
      ok: false,
      error: "unauthorized_role",
      message: "Perfil não autorizado a disparar a Júlia.",
    });
    expect(isJuliaEnvelopeFailure(body)).toBe(true);
    expect(humanizeJuliaBusinessFailure(body)).toContain("Perfil não autorizado");
  });

  it("detects cross_tenant_forbidden envelope as failure", () => {
    const body = parseAiAgentResponseBody({
      ok: false,
      error: "cross_tenant_forbidden",
      message: "Este caso não pertence ao tenant informado.",
    });
    expect(isJuliaEnvelopeFailure(body)).toBe(true);
  });

  it("detects missing_params envelope as failure", () => {
    const body = parseAiAgentResponseBody({
      ok: false,
      error: "missing_params",
      message: "Informe case_id, message e tenant_id.",
    });
    expect(isJuliaEnvelopeFailure(body)).toBe(true);
  });

  it("detects human_acknowledgment_required envelope as failure", () => {
    const body = parseAiAgentResponseBody({
      ok: false,
      error: "human_acknowledgment_required",
      message: "Confirmação humana obrigatória para este disparo.",
    });
    expect(isJuliaEnvelopeFailure(body)).toBe(true);
    expect(humanizeJuliaBusinessFailure(body)).toContain("Confirmação humana");
  });

  it("does not flag successful envelope as failure", () => {
    const body = parseAiAgentResponseBody({
      ok: true,
      error: null,
      response: "Boa tarde, tudo bem?",
    });
    expect(isJuliaEnvelopeFailure(body)).toBe(false);
  });
});

describe("Julia dispatch auth — permission matrix alignment", () => {
  const allowedRoles: AppRole[] = ["super_admin", "tenant_admin", "supervisor", "operator"];
  const deniedRoles: AppRole[] = ["auditor", "readonly"];

  it("frontend permission matrix matches backend dispatch roles (allowed)", () => {
    for (const role of allowedRoles) {
      expect(canPerformAction(role, "ai_agent", "dispatch")).toBe(true);
    }
  });

  it("frontend permission matrix matches backend dispatch roles (denied)", () => {
    for (const role of deniedRoles) {
      expect(canPerformAction(role, "ai_agent", "dispatch")).toBe(false);
    }
  });
});
