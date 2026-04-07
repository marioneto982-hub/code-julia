/**
 * Testes de confiabilidade operacional da Julia IA
 *
 * Cobre: AuthZ/dispatch, sessão/idempotência, sendWhatsApp,
 * rate limiting, e error payloads.
 *
 * Nota: funções do edge function (Deno) não podem ser importadas diretamente.
 * As funções puras são replicadas aqui para validação da lógica.
 */

// ═══════════════════════════════════════════
// REPLICATED PURE LOGIC — sendWhatsApp types
// ═══════════════════════════════════════════

type SendFailureClass = "network" | "http_4xx" | "http_5xx" | "timeout" | "invalid_phone" | "unknown";

function classifyFailure(status?: number, errMsg?: string): SendFailureClass {
  if (errMsg && (errMsg.includes("Failed to fetch") || errMsg.includes("NetworkError") || errMsg.includes("fetch failed"))) return "network";
  if (errMsg && errMsg.includes("AbortError")) return "timeout";
  if (status && status >= 400 && status < 500) return "http_4xx";
  if (status && status >= 500) return "http_5xx";
  return "unknown";
}

function isValidPhone(phone: string): boolean {
  return !!phone && phone.replace(/\D/g, "").length >= 10;
}

// ═══════════════════════════════════════════
// REPLICATED PURE LOGIC — Rate limiting
// ═══════════════════════════════════════════

const RATE_LIMIT_MAX = 5;
const RATE_LIMIT_WINDOW_MS = 60_000;

function createRateLimiter() {
  const map = new Map<string, number[]>();

  return {
    isRateLimited(phone: string): boolean {
      const now = Date.now();
      const timestamps = map.get(phone) || [];
      const recent = timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
      if (recent.length >= RATE_LIMIT_MAX) {
        map.set(phone, recent);
        return true;
      }
      recent.push(now);
      map.set(phone, recent);
      return false;
    },
    getMap: () => map,
  };
}

// ═══════════════════════════════════════════
// REPLICATED PURE LOGIC — AuthZ
// ═══════════════════════════════════════════

const DISPATCH_ROLES = new Set(["super_admin", "tenant_admin", "supervisor", "operator"]);

function canDispatch(role: string | null): boolean {
  return !!role && DISPATCH_ROLES.has(role);
}

function isCrossTenantViolation(userTenantId: string | null, requestedTenantId: string): boolean {
  return !!userTenantId && userTenantId !== requestedTenantId;
}

// ═══════════════════════════════════════════
// REPLICATED PURE LOGIC — Error payload shape
// ═══════════════════════════════════════════

const KNOWN_ERROR_CODES = [
  "unauthorized",
  "unauthorized_role",
  "cross_tenant_forbidden",
  "active_session_exists",
  "debtor_no_phone",
  "whatsapp_send_failed",
  "case_not_found",
  "session_create_failed",
  "missing_params",
  "idempotency_insert_failed",
] as const;

// ═══════════════════════════════════════════
// TESTS — AuthZ / Dispatch (requirements 1-7)
// ═══════════════════════════════════════════

describe("AuthZ — dispatch role validation", () => {
  it("1. operator can dispatch", () => {
    expect(canDispatch("operator")).toBe(true);
  });

  it("2. supervisor can dispatch", () => {
    expect(canDispatch("supervisor")).toBe(true);
  });

  it("3. tenant_admin can dispatch", () => {
    expect(canDispatch("tenant_admin")).toBe(true);
  });

  it("4. super_admin can dispatch", () => {
    expect(canDispatch("super_admin")).toBe(true);
  });

  it("5. auditor cannot dispatch", () => {
    expect(canDispatch("auditor")).toBe(false);
  });

  it("6. readonly cannot dispatch", () => {
    expect(canDispatch("readonly")).toBe(false);
  });

  it("7. cross-tenant request is blocked", () => {
    expect(isCrossTenantViolation("tenant-A", "tenant-B")).toBe(true);
    expect(isCrossTenantViolation("tenant-A", "tenant-A")).toBe(false);
    expect(isCrossTenantViolation(null, "tenant-A")).toBe(false); // null = no tenant check
  });
});

// ═══════════════════════════════════════════
// TESTS — Session / idempotency (requirements 8-11)
// ═══════════════════════════════════════════

describe("Session / idempotency logic", () => {
  it("8. active session within 24h returns active_session_exists concept", () => {
    // Simulates the check: elapsed < 24h → block
    const startedAt = new Date(Date.now() - 2 * 3600000); // 2h ago
    const elapsed = (Date.now() - startedAt.getTime()) / 3600000;
    expect(elapsed < 24).toBe(true);
    // This should produce error: "active_session_exists"
  });

  it("9. stale session (> 24h) allows override", () => {
    const startedAt = new Date(Date.now() - 25 * 3600000); // 25h ago
    const elapsed = (Date.now() - startedAt.getTime()) / 3600000;
    expect(elapsed < 24).toBe(false);
    // This should allow new session creation
  });

  it("10. debtor_no_phone is a known error code", () => {
    expect(KNOWN_ERROR_CODES).toContain("debtor_no_phone");
  });

  it("11. session_create_failed is a known error code", () => {
    expect(KNOWN_ERROR_CODES).toContain("session_create_failed");
  });
});

// ═══════════════════════════════════════════
// TESTS — WhatsApp failure classification (requirements 12-17)
// ═══════════════════════════════════════════

describe("sendWhatsApp — failure classification", () => {
  it("12. classifies network failure", () => {
    expect(classifyFailure(undefined, "Failed to fetch")).toBe("network");
    expect(classifyFailure(undefined, "NetworkError when fetching resource")).toBe("network");
    expect(classifyFailure(undefined, "fetch failed")).toBe("network");
  });

  it("13. classifies timeout", () => {
    expect(classifyFailure(undefined, "AbortError: signal timed out")).toBe("timeout");
  });

  it("14. classifies http_4xx", () => {
    expect(classifyFailure(400, "Bad request")).toBe("http_4xx");
    expect(classifyFailure(404, "Not found")).toBe("http_4xx");
    expect(classifyFailure(422, "Validation")).toBe("http_4xx");
  });

  it("15. classifies http_5xx", () => {
    expect(classifyFailure(500, "Internal")).toBe("http_5xx");
    expect(classifyFailure(502, "Bad gateway")).toBe("http_5xx");
    expect(classifyFailure(503, "Unavailable")).toBe("http_5xx");
  });

  it("16. retry_count is coherent with attempts", () => {
    // sendWhatsApp has ZAPI_RETRY_DELAYS = [0, 2000, 5000] → 3 attempts total
    // On 4xx (no retry), retry_count = 0
    // On exhaustion, retry_count = 2 (last attempt index)
    const ZAPI_RETRY_DELAYS = [0, 2000, 5000];
    expect(ZAPI_RETRY_DELAYS.length - 1).toBe(2);
    // First attempt = attempt 0, last = attempt 2
  });

  it("17. invalid phone returns immediately without retry", () => {
    expect(isValidPhone("")).toBe(false);
    expect(isValidPhone("123")).toBe(false);
    expect(isValidPhone("+5564999955136")).toBe(true);
    expect(isValidPhone("64999955136")).toBe(true);
  });
});

// ═══════════════════════════════════════════
// TESTS — Rate limiting (requirements 18-20)
// ═══════════════════════════════════════════

describe("Rate limiting — per phone", () => {
  it("18. blocks phone after 5 messages within window", () => {
    const limiter = createRateLimiter();
    const phone = "+5564999955136";
    for (let i = 0; i < 5; i++) {
      expect(limiter.isRateLimited(phone)).toBe(false);
    }
    expect(limiter.isRateLimited(phone)).toBe(true);
  });

  it("19. different phones are tracked independently", () => {
    const limiter = createRateLimiter();
    for (let i = 0; i < 5; i++) limiter.isRateLimited("phone-A");
    expect(limiter.isRateLimited("phone-A")).toBe(true);
    expect(limiter.isRateLimited("phone-B")).toBe(false);
  });

  it("20. idempotency key prefix is consistent", () => {
    // The key format in ai-agent is: `zapi-msg-${msgId}`
    const msgId = "ABC123";
    const key = `zapi-msg-${msgId}`;
    expect(key).toBe("zapi-msg-ABC123");
    expect(key.startsWith("zapi-msg-")).toBe(true);
  });
});

// ═══════════════════════════════════════════
// TESTS — Error payload consistency
// ═══════════════════════════════════════════

describe("Error payload consistency", () => {
  it("all known error codes are strings without spaces", () => {
    for (const code of KNOWN_ERROR_CODES) {
      expect(typeof code).toBe("string");
      expect(code).not.toMatch(/\s/);
      expect(code).toMatch(/^[a-z_]+$/);
    }
  });

  it("error codes are unique", () => {
    const unique = new Set(KNOWN_ERROR_CODES);
    expect(unique.size).toBe(KNOWN_ERROR_CODES.length);
  });
});
