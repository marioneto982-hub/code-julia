import { describe, it, expect } from "vitest";
import { buildClausula2Paragraph } from "../../supabase/functions/_shared/confissao-divida-template.ts";

function brl(n: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(n);
}

describe("buildClausula2Paragraph", () => {
  const fmt = {
    formatBRL: brl,
    numberToWords: (v: number) => (v === 500 ? "QUINHENTOS REAIS" : `X${v}`),
    numberToCardinal: (v: number) => (v === 6 ? "SEIS" : String(v)),
    formatDateBR: (s: string) => (s ? s.split("-").reverse().join("/") : "—"),
  };

  it("com entrada e várias parcelas inclui entrada, saldo e vencimento da última", () => {
    const html = buildClausula2Paragraph({
      valorEntrada: 500,
      valorSaldo: 1830,
      numParcelas: 6,
      valorPrimeiraParcela: 307,
      valorDemaisParcelas: 305,
      dataEntradaStr: "2026-03-25",
      dataPrimeiraStr: "2026-05-05",
      dataUltimaStr: "2026-09-05",
      ...fmt,
    });
    expect(html).toContain("CLÁUSULA 2ª");
    expect(html).toContain("entrada");
    expect(html).toContain("saldo restante");
    expect(html).toContain("6 (SEIS)");
    expect(html).toContain("boletos bancários");
  });

  it("sem entrada omite bloco de entrada", () => {
    const html = buildClausula2Paragraph({
      valorEntrada: 0,
      valorSaldo: 1500,
      numParcelas: 3,
      valorPrimeiraParcela: 500,
      valorDemaisParcelas: 500,
      dataEntradaStr: "",
      dataPrimeiraStr: "2026-04-10",
      dataUltimaStr: "2026-06-10",
      ...fmt,
    });
    expect(html).not.toContain("sendo uma entrada");
    expect(html).toContain("parcelas mensais");
  });
});
