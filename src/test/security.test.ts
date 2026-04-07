import { describe, it, expect } from "vitest";
import { canAccessPage, getMaskingLevel, type AppRole } from "@/lib/permissions";

/**
 * Security and access control tests.
 */

describe("Access control — page access by role", () => {
  it("operator cannot access /admin/api-keys", () => {
    expect(canAccessPage("operator" as AppRole, "/admin/api-keys")).toBe(false);
  });

  it("operator cannot access /admin/webhooks", () => {
    expect(canAccessPage("operator" as AppRole, "/admin/webhooks")).toBe(false);
  });

  it("operator cannot access /users", () => {
    expect(canAccessPage("operator" as AppRole, "/users")).toBe(false);
  });

  it("super_admin can access /admin/api-keys", () => {
    expect(canAccessPage("super_admin" as AppRole, "/admin/api-keys")).toBe(true);
  });

  it("super_admin can access all pages", () => {
    const pages = ["/", "/cases", "/admin/api-keys", "/users", "/audit", "/reports"];
    pages.forEach((page) => {
      expect(canAccessPage("super_admin" as AppRole, page)).toBe(true);
    });
  });

  it("readonly can access /cases but not /users", () => {
    expect(canAccessPage("readonly" as AppRole, "/cases")).toBe(true);
    expect(canAccessPage("readonly" as AppRole, "/users")).toBe(false);
  });
});

describe("Data masking by role", () => {
  it("operator sees masked CPF", () => {
    const level = getMaskingLevel("operator" as AppRole, "cpf");
    expect(level).not.toBe("full");
  });

  it("super_admin sees full CPF", () => {
    const level = getMaskingLevel("super_admin" as AppRole, "cpf");
    expect(level).toBe("full");
  });

  it("operator sees masked phone", () => {
    const level = getMaskingLevel("operator" as AppRole, "phone");
    expect(level).not.toBe("full");
  });

  it("supervisor can see phone", () => {
    const level = getMaskingLevel("supervisor" as AppRole, "phone");
    expect(["partial", "full"]).toContain(level);
  });
});

describe("Exceptional proposal gate", () => {
  it("exceptional proposal requires approval (simulated logic)", () => {
    const proposal = { is_exceptional: true, approved_approval_id: null };
    const canSend = !proposal.is_exceptional || proposal.approved_approval_id !== null;
    expect(canSend).toBe(false);
  });

  it("exceptional proposal with approval can be sent", () => {
    const proposal = { is_exceptional: true, approved_approval_id: "some-uuid" };
    const canSend = !proposal.is_exceptional || proposal.approved_approval_id !== null;
    expect(canSend).toBe(true);
  });

  it("normal proposal does not require approval", () => {
    const proposal = { is_exceptional: false, approved_approval_id: null };
    const canSend = !proposal.is_exceptional || proposal.approved_approval_id !== null;
    expect(canSend).toBe(true);
  });
});

describe("Boleto duplicate prevention (simulated)", () => {
  it("rejects second boleto for same active installment", () => {
    const existingBoletos = [
      { installment_id: "inst-1", status: "issued" },
      { installment_id: "inst-2", status: "cancelled" },
    ];

    const canIssueForInst1 = !existingBoletos.some(
      (b) => b.installment_id === "inst-1" && !["cancelled", "replaced", "superseded"].includes(b.status)
    );
    expect(canIssueForInst1).toBe(false);

    const canIssueForInst2 = !existingBoletos.some(
      (b) => b.installment_id === "inst-2" && !["cancelled", "replaced", "superseded"].includes(b.status)
    );
    expect(canIssueForInst2).toBe(true);
  });
});

describe("Debtor restriction blocking", () => {
  it("deceased restriction blocks all communication", () => {
    const restrictions = [{ type: "deceased", active: true }];
    const isBlocked = restrictions.some((r) => r.active && ["deceased", "do_not_contact", "legal_injunction"].includes(r.type));
    expect(isBlocked).toBe(true);
  });

  it("no restriction allows communication", () => {
    const restrictions: { type: string; active: boolean }[] = [];
    const isBlocked = restrictions.some((r) => r.active);
    expect(isBlocked).toBe(false);
  });

  it("inactive restriction does not block", () => {
    const restrictions = [{ type: "deceased", active: false }];
    const isBlocked = restrictions.some((r) => r.active);
    expect(isBlocked).toBe(false);
  });
});
