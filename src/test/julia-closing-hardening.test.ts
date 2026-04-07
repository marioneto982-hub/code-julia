/**
 * ETAPA 4 — Hardening da transição Fase 4 → Fase 5 (fechamento)
 *
 * Cobre os 9 casos do enunciado + falsos positivos conhecidos.
 * Regra de ouro:
 * - aceites realmente claros AVANÇAM
 * - dúvidas / objeções / vagueza NÃO sobem para fechamento
 *
 * Não regredir o que ETAPAS 1/2/3 já corrigiram.
 */
import { describe, expect, it } from "vitest";
import {
  closingIntentAllowed,
  isStrongExplicitClosingPhrase,
  narrowPriceObjection,
} from "@supabase-shared/julia-closing-gates.ts";

describe("ETAPA 4 — Gate de fechamento (9 casos do enunciado)", () => {
  // ── Aceites fortes: SOBEM ──
  it('"fechado" → libera fechamento (forte, com ou sem oferta)', () => {
    expect(closingIntentAllowed("acceptance", "fechado", true, false)).toBe(true);
    expect(closingIntentAllowed("acceptance", "fechado", true, true)).toBe(true);
  });

  it('"quero fechar" → libera fechamento (forte)', () => {
    expect(closingIntentAllowed("acceptance", "quero fechar", true, false)).toBe(true);
    expect(closingIntentAllowed("acceptance", "quero fechar", true, true)).toBe(true);
  });

  it('"manda o pix" → libera fechamento (forte / payment_intent_high)', () => {
    expect(closingIntentAllowed("payment_intent_high", "manda o pix", true, false)).toBe(true);
    expect(closingIntentAllowed("acceptance", "manda o pix", true, false)).toBe(true);
  });

  // ── Aceites fracos: SÓ COM CONTEXTO ──
  it('"ok" sozinho sem oferta NÃO libera fechamento', () => {
    expect(closingIntentAllowed("acceptance", "ok", true, false)).toBe(false);
  });

  it('"ok" com oferta concreta + confirmação positiva libera', () => {
    expect(closingIntentAllowed("acceptance", "ok", true, true)).toBe(true);
  });

  it('"sim" sozinho sem oferta NÃO libera fechamento', () => {
    expect(closingIntentAllowed("acceptance", "sim", true, false)).toBe(false);
  });

  it('"sim" com oferta concreta + confirmação positiva libera', () => {
    expect(closingIntentAllowed("acceptance", "sim", true, true)).toBe(true);
  });

  it('"pode ser" sem oferta NÃO libera (já saudável, não regredir)', () => {
    expect(closingIntentAllowed("acceptance", "pode ser", true, false)).toBe(false);
  });

  it('"pode ser" com oferta libera (já saudável)', () => {
    expect(closingIntentAllowed("acceptance", "pode ser", true, true)).toBe(true);
  });

  // ── Vagueza: NUNCA SOBE ──
  it('"acho que dá" NÃO libera fechamento mesmo com oferta + confirmação', () => {
    expect(closingIntentAllowed("acceptance", "acho que dá", true, true)).toBe(false);
    expect(closingIntentAllowed("acceptance", "acho que dá", true, false)).toBe(false);
  });

  it('"talvez" / "vou ver" / "deixa eu pensar" NÃO sobem mesmo com oferta', () => {
    expect(closingIntentAllowed("acceptance", "talvez", true, true)).toBe(false);
    expect(closingIntentAllowed("acceptance", "vou ver", true, true)).toBe(false);
    expect(closingIntentAllowed("acceptance", "deixa eu pensar", true, true)).toBe(false);
    expect(closingIntentAllowed("acceptance", "quem sabe", true, true)).toBe(false);
  });

  // ── Dúvidas: NÃO SOBE ──
  it('"como funciona?" NÃO libera fechamento (continua dúvida)', () => {
    expect(closingIntentAllowed("payment_intent_high", "como funciona?", true, false)).toBe(false);
    expect(closingIntentAllowed("acceptance", "como funciona?", true, true)).toBe(false);
  });

  // ── Objeções: NÃO SOBE ──
  it('"tá caro" NÃO libera fechamento, mesmo se classificado como acceptance/payment_intent_high', () => {
    expect(closingIntentAllowed("acceptance", "tá caro", true, true)).toBe(false);
    expect(closingIntentAllowed("payment_intent_high", "tá caro", true, true)).toBe(false);
    expect(narrowPriceObjection("tá caro")).toBe(true);
  });

  it('"muito caro" / "não tenho esse valor" NÃO sobem', () => {
    expect(closingIntentAllowed("acceptance", "muito caro", true, true)).toBe(false);
    expect(closingIntentAllowed("acceptance", "não tenho esse valor", true, true)).toBe(false);
  });
});

describe("ETAPA 4 — isStrongExplicitClosingPhrase preserva contratos", () => {
  it.each(["fechado", "quero fechar", "manda o pix", "aceito", "combinado", "topo"])(
    "reconhece forte: %s",
    (msg) => {
      expect(isStrongExplicitClosingPhrase(msg)).toBe(true);
    },
  );

  it.each(["ok", "sim", "pode ser", "tá bom", "talvez", "acho que dá"])(
    "NÃO reconhece como forte: %s",
    (msg) => {
      expect(isStrongExplicitClosingPhrase(msg)).toBe(false);
    },
  );
});

describe("ETAPA 4 — preservação das ETAPAS anteriores (anti-regressão)", () => {
  it('promise_to_pay com texto inocente continua liberando', () => {
    expect(closingIntentAllowed("promise_to_pay", "vou pagar amanhã", true, true)).toBe(true);
  });

  it('payment_intent_high com gatilho operacional libera', () => {
    expect(closingIntentAllowed("payment_intent_high", "manda o pix por favor", true, false)).toBe(true);
  });

  it('"combinado" libera mesmo sem lastOfferContext (forte)', () => {
    expect(closingIntentAllowed("acceptance", "combinado", true, false)).toBe(true);
  });
});
