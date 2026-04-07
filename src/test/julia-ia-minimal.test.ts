import { describe, expect, it } from "vitest";
import { applyHardGuards } from "@supabase-shared/julia-hard-guards";
import {
  caseRowMatchesTenant,
  coalesceAiPhaseForUi,
  humanizeJuliaBusinessFailure,
  humanizeJuliaDispatchError,
  isAgentInactiveNote,
  isAiAgentInternalCallAuthorized,
  isCaseNotFoundNote,
  isDebtorPhoneMissing,
  isJuliaDispatchDeliveryIncomplete,
  isJuliaEnvelopeFailure,
  isSessionCreateFailedNote,
  isSessionHardIgnored,
  parseAiAgentResponseBody,
  shouldRetryZapiHttpSend,
} from "@/lib/julia/aiAgentContract";

describe("Júlia IA — autenticação interna __SYSTEM_INITIATE__", () => {
  const srk = "test-service-role-key";

  it("permite apenas Authorization Bearer igual à service role ( modelo atual )", () => {
    expect(isAiAgentInternalCallAuthorized(`Bearer ${srk}`, srk)).toBe(true);
  });

  it("nega JWT de usuário (não é service role)", () => {
    expect(isAiAgentInternalCallAuthorized("Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.x", srk)).toBe(false);
  });

  it("nega sem header", () => {
    expect(isAiAgentInternalCallAuthorized(null, srk)).toBe(false);
  });

  /**
   * Lacuna documentada: não existe matriz roles × __SYSTEM_INITIATE__ no backend;
   * o dispatch do CRM depende de invoke com sessão do usuário — ver auditoria de produto.
   */
});

describe("Júlia IA — cross-tenant (contrato de dados)", () => {
  it("caso só é válido se tenant da linha bate com tenant da requisição", () => {
    expect(caseRowMatchesTenant("t-a", "t-a")).toBe(true);
    expect(caseRowMatchesTenant("t-a", "t-b")).toBe(false);
    expect(caseRowMatchesTenant(null, "t-a")).toBe(false);
  });
});

describe("Júlia IA — session lock / sessão", () => {
  it("detecta ignored session_locked no JSON (envelope novo ou legado)", () => {
    const legacy = parseAiAgentResponseBody({ ok: true, ignored: "session_locked" });
    expect(isSessionHardIgnored(legacy)).toBe(true);
    const neu = parseAiAgentResponseBody({
      ok: false,
      ignored: "session_locked",
      error: "active_session_exists",
      message: "x",
    });
    expect(isSessionHardIgnored(neu)).toBe(true);
    expect(isJuliaEnvelopeFailure(neu)).toBe(true);
  });

  it("detecta session_create_failed / note legada", () => {
    expect(isSessionCreateFailedNote(parseAiAgentResponseBody({ ok: false, error: "session_create_failed" }))).toBe(
      true,
    );
    expect(isSessionCreateFailedNote(parseAiAgentResponseBody({ ok: true, note: "session_failed" }))).toBe(true);
  });

  it("isJuliaEnvelopeFailure com ok explícito", () => {
    expect(isJuliaEnvelopeFailure(parseAiAgentResponseBody({ ok: false, error: "case_not_found", message: "m" }))).toBe(
      true,
    );
    expect(isJuliaEnvelopeFailure(parseAiAgentResponseBody({ ok: true, error: null, response: "x" }))).toBe(false);
    expect(humanizeJuliaBusinessFailure(parseAiAgentResponseBody({ ok: false, error: "x", message: "Ops" }))).toBe("Ops");
  });

  it("dispatch manual: ok true com dispatch_ok false é entrega incompleta (não é sucesso na UI)", () => {
    const b = parseAiAgentResponseBody({ ok: true, error: null, dispatch_ok: false, response: "Olá" });
    expect(isJuliaEnvelopeFailure(b)).toBe(false);
    expect(isJuliaDispatchDeliveryIncomplete(b)).toBe(true);
    expect(humanizeJuliaBusinessFailure(b)).toMatch(/WhatsApp/i);
  });

  it("dispatch_ok omitido com ok true não marca entrega incompleta", () => {
    const b = parseAiAgentResponseBody({ ok: true, response: "x" });
    expect(isJuliaDispatchDeliveryIncomplete(b)).toBe(false);
  });

  it("dispatch_ok true com ok true não é incompleto", () => {
    const b = parseAiAgentResponseBody({ ok: true, dispatch_ok: true, response: "x" });
    expect(isJuliaDispatchDeliveryIncomplete(b)).toBe(false);
  });

  it("legado: ok true + skipped active_session_exists conta como entrega incompleta no disparo manual", () => {
    const b = parseAiAgentResponseBody({
      ok: true,
      skipped: "active_session_exists",
      session_id: "x",
    });
    expect(isJuliaDispatchDeliveryIncomplete(b)).toBe(true);
  });
});

describe("Júlia IA — debtor_no_phone", () => {
  it("telefone vazio ou muito curto é inválido para disparo WhatsApp", () => {
    expect(isDebtorPhoneMissing(null)).toBe(true);
    expect(isDebtorPhoneMissing("")).toBe(true);
    expect(isDebtorPhoneMissing("123")).toBe(true);
  });

  it("telefone com DDI/DDD mínimo passa", () => {
    expect(isDebtorPhoneMissing("5564999995136")).toBe(false);
  });
});

describe("Júlia IA — payloads de erro / notas", () => {
  it("parse ignora não-objeto", () => {
    expect(parseAiAgentResponseBody(null)).toBeNull();
    expect(parseAiAgentResponseBody("text")).toBeNull();
  });

  it("identifica case_not_found e agent_inactive (legado e envelope)", () => {
    expect(isCaseNotFoundNote(parseAiAgentResponseBody({ ok: true, note: "case_not_found" }))).toBe(true);
    expect(isCaseNotFoundNote(parseAiAgentResponseBody({ ok: false, error: "case_not_found" }))).toBe(true);
    expect(isAgentInactiveNote(parseAiAgentResponseBody({ ok: true, note: "agent_inactive" }))).toBe(true);
    expect(isAgentInactiveNote(parseAiAgentResponseBody({ ok: false, error: "agent_inactive" }))).toBe(true);
  });
});

describe("Júlia IA — política Z-API / retry (contrato desejado)", () => {
  const max = 3;

  it("rede ou timeout: retenta se ainda há tentativas", () => {
    expect(shouldRetryZapiHttpSend(0, max, null, true)).toBe(true);
    expect(shouldRetryZapiHttpSend(0, max, null, false)).toBe(true);
    expect(shouldRetryZapiHttpSend(max, max, 500, true)).toBe(false);
  });

  it("HTTP 5xx e 429: retentável", () => {
    expect(shouldRetryZapiHttpSend(0, max, 500, false)).toBe(true);
    expect(shouldRetryZapiHttpSend(0, max, 502, false)).toBe(true);
    expect(shouldRetryZapiHttpSend(0, max, 429, false)).toBe(true);
  });

  it("HTTP 4xx (exceto política genérica): não retenta neste contrato", () => {
    expect(shouldRetryZapiHttpSend(0, max, 400, false)).toBe(false);
    expect(shouldRetryZapiHttpSend(0, max, 401, false)).toBe(false);
    expect(shouldRetryZapiHttpSend(0, max, 403, false)).toBe(false);
    expect(shouldRetryZapiHttpSend(0, max, 404, false)).toBe(false);
  });
});

describe("Júlia IA — humanizeJuliaDispatchError", () => {
  it("mapeia rede e non-2xx genéricos", () => {
    expect(humanizeJuliaDispatchError("TypeError: Failed to fetch")).toMatch(/conexão/i);
    expect(humanizeJuliaDispatchError("Edge Function returned a non-2xx status code")).toMatch(/Júlia/i);
  });

  it("401 sem mensagem", () => {
    expect(humanizeJuliaDispatchError(null, 401)).toMatch(/autorização/i);
  });

  it("repassa mensagem conhecida quando não casar heurística", () => {
    expect(humanizeJuliaDispatchError("Campo obrigatório")).toBe("Campo obrigatório");
  });
});

describe("Júlia IA — negotiation_phase ?? current_phase", () => {
  it("prioriza negotiation_phase quando ambos existem", () => {
    expect(coalesceAiPhaseForUi(4, 3)).toBe(4);
  });

  it("cai para current_phase quando negotiation é null", () => {
    expect(coalesceAiPhaseForUi(null, 2)).toBe(2);
    expect(coalesceAiPhaseForUi(undefined, 2)).toBe(2);
  });

  it("null se nenhum definido", () => {
    expect(coalesceAiPhaseForUi(null, null)).toBeNull();
  });
});

describe("Júlia IA — hard guards (regressão)", () => {
  it("GUARD 1 remove pedido de foto de documento (padrão foto + do + RG, sem palavra no meio)", () => {
    const { response, violations } = applyHardGuards({
      response: "Por favor envie uma foto do RG.",
      intent: "unclear",
      phase: 2,
      cpfConfirmed: false,
      inboundMessage: "ok",
    });
    expect(violations.some((v) => v.rule === "GUARD_1_DOCUMENT_PHOTO")).toBe(true);
    expect(response.toLowerCase()).not.toMatch(/foto.*\brg\b/i);
  });

  it("GUARD 1 — gap conhecido: 'foto do seu RG' não casa o regex atual (evitar falso sentimento de cobertura total)", () => {
    const { violations } = applyHardGuards({
      response: "Envie foto do seu RG por favor.",
      intent: "unclear",
      phase: 2,
      cpfConfirmed: false,
      inboundMessage: "ok",
    });
    expect(violations.filter((v) => v.rule === "GUARD_1_DOCUMENT_PHOTO")).toHaveLength(0);
  });

  it("GUARD 3 substitui resposta quando já paguei + debt_denial", () => {
    const { response, violations } = applyHardGuards({
      response: "Posso oferecer 12x.",
      intent: "debt_denial",
      phase: 4,
      cpfConfirmed: true,
      inboundMessage: "já paguei essa conta",
    });
    expect(violations.some((v) => v.rule === "GUARD_3_JA_PAGUEI_BLOCK")).toBe(true);
    expect(response).toMatch(/verificar no sistema/i);
    expect(response).not.toMatch(/12x/i);
  });

  it("GUARD 6 substitui URL não allowlist", () => {
    const { response, violations } = applyHardGuards({
      response: "Acesse https://golpe.com/pague",
      intent: "unclear",
      phase: 3,
      cpfConfirmed: true,
      inboundMessage: "oi",
    });
    expect(violations.some((v) => v.rule === "GUARD_6_FABRICATED_URL")).toBe(true);
    expect(response).toContain("[link será enviado em seguida]");
  });

  it("GUARD 8 substitui valor inflado pelo correto e retorna blocked", () => {
    const { response, violations, blocked } = applyHardGuards({
      response: "Total R$ 50.000,00",
      intent: "negotiation_request",
      phase: 4,
      cpfConfirmed: true,
      inboundMessage: "quanto",
      valorComJuros: 1000,
    });
    expect(violations.some((v) => v.rule === "GUARD_8_INFLATED_VALUE")).toBe(true);
    expect(violations.find((v) => v.rule === "GUARD_8_INFLATED_VALUE")?.action).toBe("replaced");
    expect(blocked).toBe(true);
    expect(response).toContain("1.000");
    expect(response).not.toContain("50.000");
  });
});
