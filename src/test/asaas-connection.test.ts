import { describe, expect, it } from "vitest";

import { normalizeAsaasConnectionResult } from "@/lib/payments/asaasConnection";

describe("Asaas connection result normalization", () => {
  it("treats backend success=true as success", () => {
    const result = normalizeAsaasConnectionResult({
      success: true,
      credential_source: "provided",
    });

    expect(result.status).toBe("success");
    expect(result.message).toContain("informada agora");
  });

  it("treats backend success=false as error even with HTTP 200", () => {
    const result = normalizeAsaasConnectionResult({
      success: false,
      detail: "Asaas HTTP 401: unauthorized",
      credential_source: "stored",
    });

    expect(result.status).toBe("error");
    expect(result.message).toContain("401");
  });

  it("prefers transport error when function invoke fails", () => {
    const result = normalizeAsaasConnectionResult(null, {
      message: "Edge Function returned a non-2xx status code",
    });

    expect(result.status).toBe("error");
    expect(result.message).toContain("non-2xx");
  });
});
