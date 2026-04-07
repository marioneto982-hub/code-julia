import { describe, it, expect } from "vitest";
import {
  stripCnpjDigits,
  formatCnpjMaskedInput,
  cnpjStoredToMasked,
  cnpjInputToStorage,
} from "@/lib/cnpj-format";

describe("cnpj-format", () => {
  it("formatCnpjMaskedInput aplica máscara em tempo real (apenas dígitos)", () => {
    expect(formatCnpjMaskedInput("49848394000121")).toBe("49.848.394/0001-21");
    expect(formatCnpjMaskedInput("49.848.394/0001-21")).toBe("49.848.394/0001-21");
  });

  it("limita a 14 dígitos", () => {
    expect(stripCnpjDigits("123456789012345678")).toBe("12345678901234");
  });

  it("persistência: banco somente dígitos; exibição mascarada ao reabrir", () => {
    const stored = cnpjInputToStorage("49.848.394/0001-21");
    expect(stored).toBe("49848394000121");
    expect(cnpjStoredToMasked(stored)).toBe("49.848.394/0001-21");
  });
});
