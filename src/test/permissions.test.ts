import { describe, it, expect } from "vitest";
import {
  canAccessPage,
  canPerformAction,
  getMaskingLevel,
  maskCPF,
  maskPhone,
  maskCNPJ,
  getAccessiblePages,
  type AppRole,
} from "@/lib/permissions";

describe("canAccessPage", () => {
  it("returns false for null role", () => {
    expect(canAccessPage(null, "/")).toBe(false);
  });

  it("allows super_admin to access all pages", () => {
    const pages = ["/", "/settings", "/permissions", "/integrations", "/audit"];
    pages.forEach((p) => expect(canAccessPage("super_admin", p)).toBe(true));
  });

  it("blocks operator from admin-only pages", () => {
    expect(canAccessPage("operator", "/settings")).toBe(false);
    expect(canAccessPage("operator", "/permissions")).toBe(false);
    expect(canAccessPage("operator", "/integrations")).toBe(false);
  });

  it("allows operator to access operational pages", () => {
    expect(canAccessPage("operator", "/cases")).toBe(true);
    expect(canAccessPage("operator", "/inbox")).toBe(true);
    expect(canAccessPage("operator", "/negotiations")).toBe(true);
  });

  it("allows auditor to access audit and compliance pages", () => {
    expect(canAccessPage("auditor", "/audit")).toBe(true);
    expect(canAccessPage("auditor", "/reports")).toBe(true);
    expect(canAccessPage("auditor", "/agreements")).toBe(true);
  });

  it("blocks readonly from operational pages", () => {
    expect(canAccessPage("readonly", "/inbox")).toBe(false);
    expect(canAccessPage("readonly", "/operational")).toBe(false);
  });

  it("allows access to unknown pages by default", () => {
    expect(canAccessPage("operator", "/unknown-page")).toBe(true);
  });
});

describe("canPerformAction", () => {
  it("returns false for null role", () => {
    expect(canPerformAction(null, "cases", "create")).toBe(false);
  });

  it("allows super_admin to delete cases", () => {
    expect(canPerformAction("super_admin", "cases", "delete")).toBe(true);
  });

  it("blocks operator from deleting cases", () => {
    expect(canPerformAction("operator", "cases", "delete")).toBe(false);
  });

  it("allows operator to edit cases", () => {
    expect(canPerformAction("operator", "cases", "edit")).toBe(true);
  });

  it("blocks operator from creating cases", () => {
    expect(canPerformAction("operator", "cases", "create")).toBe(false);
  });

  it("allows supervisor to assign cases", () => {
    expect(canPerformAction("supervisor", "cases", "assign")).toBe(true);
  });

  it("returns false for unknown resource", () => {
    expect(canPerformAction("super_admin", "unknown", "create")).toBe(false);
  });
});

describe("getMaskingLevel", () => {
  it("returns hidden for null role", () => {
    expect(getMaskingLevel(null, "cpf")).toBe("hidden");
  });

  it("returns full for super_admin", () => {
    expect(getMaskingLevel("super_admin", "cpf")).toBe("full");
    expect(getMaskingLevel("super_admin", "phone")).toBe("full");
    expect(getMaskingLevel("super_admin", "address")).toBe("full");
  });

  it("returns partial for operator CPF", () => {
    expect(getMaskingLevel("operator", "cpf")).toBe("partial");
  });

  it("returns hidden for readonly address", () => {
    expect(getMaskingLevel("readonly", "address")).toBe("hidden");
  });
});

describe("maskCPF", () => {
  it("returns full value for full level", () => {
    expect(maskCPF("123.456.789-00", "full")).toBe("123.456.789-00");
  });

  it("masks beginning and end for partial level", () => {
    expect(maskCPF("123.456.789-00", "partial")).toBe("***.456.789-**");
  });

  it("fully masks for hidden level", () => {
    expect(maskCPF("123.456.789-00", "hidden")).toBe("***.***.***-**");
  });
});

describe("maskPhone", () => {
  it("returns full value for full level", () => {
    expect(maskPhone("(11) 99999-1234", "full")).toBe("(11) 99999-1234");
  });

  it("shows only last 4 digits for partial level", () => {
    expect(maskPhone("(11) 99999-1234", "partial")).toBe("(11) ****-1234");
  });

  it("fully masks for hidden level", () => {
    expect(maskPhone("(11) 99999-1234", "hidden")).toBe("(**) *****-****");
  });
});

describe("maskCNPJ", () => {
  it("returns full value for full level", () => {
    expect(maskCNPJ("12.345.678/0001-90", "full")).toBe("12.345.678/0001-90");
  });

  it("masks beginning and end for partial", () => {
    expect(maskCNPJ("12.345.678/0001-90", "partial")).toBe("**.345.678/0001-**");
  });

  it("fully masks for hidden", () => {
    expect(maskCNPJ("12.345.678/0001-90", "hidden")).toBe("**.***.****/****-**");
  });
});

describe("ai_agent dispatch permission", () => {
  const allowed: AppRole[] = ["super_admin", "tenant_admin", "supervisor", "operator"];
  const denied: AppRole[] = ["auditor", "readonly"];

  it("allows dispatch for authorized roles", () => {
    for (const role of allowed) {
      expect(canPerformAction(role, "ai_agent", "dispatch")).toBe(true);
    }
  });

  it("blocks dispatch for unauthorized roles", () => {
    for (const role of denied) {
      expect(canPerformAction(role, "ai_agent", "dispatch")).toBe(false);
    }
  });

  it("blocks dispatch for null role", () => {
    expect(canPerformAction(null, "ai_agent", "dispatch")).toBe(false);
  });
});

describe("getAccessiblePages", () => {
  it("returns empty array for null role", () => {
    expect(getAccessiblePages(null)).toEqual([]);
  });

  it("super_admin has more pages than operator", () => {
    const adminPages = getAccessiblePages("super_admin");
    const operatorPages = getAccessiblePages("operator");
    expect(adminPages.length).toBeGreaterThan(operatorPages.length);
  });

  it("readonly has limited pages", () => {
    const pages = getAccessiblePages("readonly");
    expect(pages).toContain("/");
    expect(pages).toContain("/cases");
    expect(pages).not.toContain("/settings");
    expect(pages).not.toContain("/permissions");
  });
});
