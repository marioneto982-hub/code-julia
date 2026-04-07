import { describe, expect, it } from "vitest";
import {
  isCpfMaskedDenial,
  isExplicitIdentityDenial,
  isPhase1IdentityAck,
  normalizeForMatch,
} from "@supabase-shared/julia-identity-flow";

describe("Julia — CPF mascarado (negação vs incerteza)", () => {
  it("H1: não sei / não lembro não é negação de CPF", () => {
    expect(isCpfMaskedDenial("não sei")).toBe(false);
    expect(isCpfMaskedDenial("nao sei se é esse")).toBe(false);
    expect(isCpfMaskedDenial("não lembro")).toBe(false);
    expect(isCpfMaskedDenial("sem certeza")).toBe(false);
  });

  it("H1: não isolado ou negação explícita é negação", () => {
    expect(isCpfMaskedDenial("não")).toBe(true);
    expect(isCpfMaskedDenial("Não.")).toBe(true);
    expect(isCpfMaskedDenial("não sou eu")).toBe(true);
    expect(isCpfMaskedDenial("não é meu cpf")).toBe(true);
  });
});

describe("Julia — Fase 1 (confirmação de nome)", () => {
  it("H2: cumprimento genérico não confirma identidade", () => {
    expect(isPhase1IdentityAck("oi", false)).toBe(false);
    expect(isPhase1IdentityAck("boa tarde", false)).toBe(false);
    expect(isPhase1IdentityAck("fala", false)).toBe(false);
    expect(isPhase1IdentityAck("e aí", false)).toBe(false);
  });

  it("H2: confirmações fortes ou positivo explícito", () => {
    expect(isPhase1IdentityAck("sou eu", false)).toBe(true);
    expect(isPhase1IdentityAck("é comigo sim", false)).toBe(true);
    expect(isPhase1IdentityAck("é ele mesmo", false)).toBe(true);
    expect(isPhase1IdentityAck("pode falar", false)).toBe(true);
    expect(isPhase1IdentityAck("x", true)).toBe(true);
  });

  it("negação bloqueia", () => {
    expect(isPhase1IdentityAck("não sou ele", false)).toBe(false);
    expect(isExplicitIdentityDenial("não sou ele")).toBe(true);
  });
});

describe("Julia — normalização", () => {
  it("normalizeForMatch remove acentos para matchers", () => {
    expect(normalizeForMatch("Não sei")).toBe("nao sei");
  });
});
