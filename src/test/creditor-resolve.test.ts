import { describe, it, expect } from "vitest";
import {
  buildPortfolioCreditorAddress,
  resolveCreditorAgreementVars,
  formatCNPJForAgreement,
} from "../../supabase/functions/_shared/creditor-resolve.ts";

describe("creditor-resolve (carteira → documento)", () => {
  it("monta endereço completo do credor a partir da carteira", () => {
    const line = buildPortfolioCreditorAddress({
      address_street: "Av. Paulista",
      address_number: "1000",
      address_district: "Bela Vista",
      city: "São Paulo",
      state: "sp",
      address_postal_code: "01310100",
    });
    expect(line).toContain("Av. Paulista");
    expect(line).toContain("1000");
    expect(line).toContain("Bela Vista");
    expect(line).toContain("São Paulo");
    expect(line).toContain("SP");
    expect(line).toContain("CEP 01310-100");
  });

  it("carteira vinculada é fonte prioritária de NOME, CNPJ e ENDEREÇO", () => {
    const portfolio = {
      name: "Carteira Operacional X",
      store_name: "Loja Exemplo LTDA",
      cnpj: "49848394000121",
      address_street: "Rua A",
      address_number: "1",
      address_district: "Centro",
      city: "Rio de Janeiro",
      state: "RJ",
      address_postal_code: "20040020",
    };
    const vars = resolveCreditorAgreementVars(portfolio, {
      name: "Escritório Tenant",
      cnpj: "11111111000191",
      settings: { address: "Endereço do tenant que não deve aparecer", endereco: "" },
    });
    expect(vars.NOME_CREDOR).toBe("Loja Exemplo LTDA");
    expect(vars.CNPJ_CREDOR).toBe("49.848.394/0001-21");
    expect(vars.ENDERECO_CREDOR).toContain("Rua A");
    expect(vars.ENDERECO_CREDOR).not.toContain("tenant");
  });

  it("sem carteira ou sem CNPJ na carteira, usa CNPJ do tenant", () => {
    const vars = resolveCreditorAgreementVars(
      { name: "P", store_name: "", cnpj: null },
      { name: "Tenant", cnpj: "49848394000121", settings: {} },
    );
    expect(vars.CNPJ_CREDOR).toBe("49.848.394/0001-21");
  });

  it("carteira com endereço vazio mantém fallback do tenant nas settings", () => {
    const vars = resolveCreditorAgreementVars(
      {
        name: "P",
        store_name: "Loja",
        cnpj: "49848394000121",
        city: null,
        state: null,
      },
      { name: "T", cnpj: "", settings: { address: "Rua Tenant, 1 — Centro" } },
    );
    expect(vars.ENDERECO_CREDOR).toBe("Rua Tenant, 1 — Centro");
  });

  it("formatCNPJForAgreement retorna não informado sem 14 dígitos", () => {
    expect(formatCNPJForAgreement("123")).toBe("não informado");
  });
});
