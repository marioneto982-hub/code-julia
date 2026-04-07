import { describe, expect, it } from "vitest";
import {
  closingIntentAllowed,
  didOfferProposal,
  narrowPriceObjection,
  isStrongExplicitClosingPhrase,
} from "@supabase-shared/julia-closing-gates.ts";

describe("Julia — Fase 4 / portões de fechamento (evidência reproduzível)", () => {
  describe("didOfferProposal", () => {
    it("reconhece oferta com Nx de R$", () => {
      expect(didOfferProposal("Podemos em 6x de R$ 150, combinado?")).toBe(true);
    });
    it("reconhece entrada em R$ explícita", () => {
      expect(didOfferProposal("Então ficamos com entrada de R$ 200 e o restante parcelado.")).toBe(true);
    });
    it("não marca só “parcela” ou “o que acha” como proposta", () => {
      expect(didOfferProposal("Podemos ver uma parcela melhor? O que acha?")).toBe(false);
    });
  });

  describe("narrowPriceObjection", () => {
    it.each([
      "tá caro",
      "está caro",
      "ta caro",
      "muito caro",
      "ficou caro",
    ])("valor coloquial: %s", (msg) => {
      expect(narrowPriceObjection(msg)).toBe(true);
    });

    it("não trata ‘já paguei’ como objeção de preço para escada", () => {
      expect(narrowPriceObjection("já paguei, tá caro")).toBe(false);
    });

    it("não trata ‘não devo’ como objeção de preço para escada", () => {
      expect(narrowPriceObjection("não devo nada e tá caro")).toBe(false);
    });
  });

  describe("closingIntentAllowed", () => {
    it('"pode ser" sem contexto de oferta não libera fechamento (aceite fraco)', () => {
      expect(closingIntentAllowed("acceptance", "pode ser", true, false)).toBe(false);
    });

    it('"pode ser" com contexto de oferta e confirmação positiva libera', () => {
      expect(closingIntentAllowed("acceptance", "pode ser", true, true)).toBe(true);
    });

    it('"combinado" conta como aceite forte sem exigir lastOfferContext', () => {
      expect(closingIntentAllowed("acceptance", "combinado", true, false)).toBe(true);
    });

    it('"como funciona?" bloqueia alta intenção operacional (payment_intent_high)', () => {
      expect(closingIntentAllowed("payment_intent_high", "como funciona?", true, false)).toBe(false);
    });

    it('"quanto é a entrada?" sozinha não libera fechamento', () => {
      expect(closingIntentAllowed("payment_intent_high", "quanto é a entrada?", true, false)).toBe(false);
    });

    it("payment_intent_high com ‘manda o pix’ libera sem oferta prévia na regex auxiliar", () => {
      expect(closingIntentAllowed("payment_intent_high", "manda o pix", true, false)).toBe(true);
    });
  });

  describe("isStrongExplicitClosingPhrase", () => {
    it("marca frases de fechamento claro", () => {
      expect(isStrongExplicitClosingPhrase("combinado, manda o pix")).toBe(true);
    });
    it("não marca ‘pode ser’ sozinho como forte", () => {
      expect(isStrongExplicitClosingPhrase("pode ser")).toBe(false);
    });
  });
});
