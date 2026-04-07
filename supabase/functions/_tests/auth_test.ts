/**
 * Tests for _shared/auth.ts
 *
 * Covers the JWT-auth layer shared by generate-payment and send-to-zapsign.
 * No real Supabase instance required — all DB calls are mocked.
 *
 * Run: deno test supabase/functions/_tests/auth_test.ts
 */

import {
  assertEquals,
  assertNotEquals,
} from "https://deno.land/std@0.168.0/testing/asserts.ts";
import {
  getCallerContext,
  assertTenantOwnership,
} from "../_shared/auth.ts";

// ─── Mock Supabase client factory ────────────────────────────────────────────

/**
 * Creates a minimal mock of the Supabase client that only covers the calls
 * made inside getCallerContext:
 *   1. sb.auth.getUser(jwt)
 *   2. sb.from("user_roles").select("tenant_id").eq("user_id", ...).maybeSingle()
 */
function makeMockSb(opts: {
  jwtValid: boolean;
  tenantId?: string | null;
  roleError?: boolean;
}) {
  return {
    auth: {
      getUser: async (_jwt: string) => {
        if (opts.jwtValid) {
          return { data: { user: { id: "user-uuid-123" } }, error: null };
        }
        return { data: { user: null }, error: { message: "invalid jwt" } };
      },
    },
    from: (_table: string) => ({
      select: (_cols: string) => ({
        eq: (_col: string, _val: string) => ({
          maybeSingle: async () => {
            if (opts.roleError) {
              return { data: null, error: { message: "db error" } };
            }
            return {
              data: opts.tenantId != null ? { tenant_id: opts.tenantId } : null,
              error: null,
            };
          },
        }),
      }),
    }),
  } as any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

// ─── getCallerContext ─────────────────────────────────────────────────────────

Deno.test(
  "getCallerContext: 401 when Authorization header is absent",
  async () => {
    const req = new Request("http://localhost/generate-payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caso_id: "any" }),
    });

    const sb = makeMockSb({ jwtValid: false });
    const ctx = await getCallerContext(req, sb);

    assertEquals(ctx.ok, false);
    assertEquals((ctx as { status: number }).status, 401);
  },
);

Deno.test(
  "getCallerContext: 401 when Authorization header has no Bearer prefix",
  async () => {
    const req = new Request("http://localhost/generate-payment", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "NotBearer some-token",
      },
      body: JSON.stringify({ caso_id: "any" }),
    });

    // Header exists but doesn't start with "Bearer " → jwt is null
    const authHeader = req.headers.get("Authorization") ?? "";
    const jwt = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
    assertEquals(jwt, null);

    const sb = makeMockSb({ jwtValid: false });
    const ctx = await getCallerContext(req, sb);
    assertEquals(ctx.ok, false);
    assertEquals((ctx as { status: number }).status, 401);
  },
);

Deno.test(
  "getCallerContext: 401 when JWT signature is invalid",
  async () => {
    const req = new Request("http://localhost/generate-payment", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer invalid.jwt.token",
      },
      body: JSON.stringify({ caso_id: "any" }),
    });

    const sb = makeMockSb({ jwtValid: false }); // auth.getUser returns null user
    const ctx = await getCallerContext(req, sb);

    assertEquals(ctx.ok, false);
    assertEquals((ctx as { status: number }).status, 401);
  },
);

Deno.test(
  "getCallerContext: 403 when valid JWT but user has no tenant assigned",
  async () => {
    const req = new Request("http://localhost/send-to-zapsign", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer valid.jwt.token",
      },
      body: JSON.stringify({ agreement_id: "any" }),
    });

    // Valid JWT, but user_roles returns null (no tenant row)
    const sb = makeMockSb({ jwtValid: true, tenantId: null });
    const ctx = await getCallerContext(req, sb);

    assertEquals(ctx.ok, false);
    assertEquals((ctx as { status: number }).status, 403);
  },
);

Deno.test(
  "getCallerContext: 500 when user_roles DB query fails",
  async () => {
    const req = new Request("http://localhost/generate-payment", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer valid.jwt.token",
      },
      body: JSON.stringify({ caso_id: "any" }),
    });

    const sb = makeMockSb({ jwtValid: true, tenantId: null, roleError: true });
    const ctx = await getCallerContext(req, sb);

    assertEquals(ctx.ok, false);
    assertEquals((ctx as { status: number }).status, 500);
  },
);

Deno.test(
  "getCallerContext: ok=true with correct tenantId on valid JWT + role",
  async () => {
    const req = new Request("http://localhost/generate-payment", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer valid.jwt.token",
      },
      body: JSON.stringify({ caso_id: "case-uuid" }),
    });

    const sb = makeMockSb({ jwtValid: true, tenantId: "tenant-abc" });
    const ctx = await getCallerContext(req, sb);

    assertEquals(ctx.ok, true);
    assertEquals((ctx as { tenantId: string }).tenantId, "tenant-abc");
    assertEquals((ctx as { userId: string }).userId, "user-uuid-123");
  },
);

// ─── assertTenantOwnership ────────────────────────────────────────────────────

Deno.test(
  "assertTenantOwnership: returns 403 error object when tenants differ",
  () => {
    // Simulates: send-to-zapsign with agreement from another tenant
    const err = assertTenantOwnership(
      "tenant-OWNER",   // resource tenant
      "tenant-CALLER",  // caller tenant (different)
      "acordo",
    );

    assertNotEquals(err, null);
    assertEquals(err!.status, 403);
    // Error message must mention the resource name
    assertEquals(err!.error.includes("acordo"), true);
  },
);

Deno.test(
  "assertTenantOwnership: returns null when tenants match",
  () => {
    // Simulates: caller is the owner → access granted
    const err = assertTenantOwnership(
      "tenant-abc",
      "tenant-abc",
      "acordo",
    );

    assertEquals(err, null);
  },
);

Deno.test(
  "assertTenantOwnership: works with default resource name",
  () => {
    const err = assertTenantOwnership("tenant-A", "tenant-B");

    assertNotEquals(err, null);
    assertEquals(err!.status, 403);
    assertEquals(err!.error.includes("recurso"), true);
  },
);

// ─── Combined flow: generate-payment 401 simulation ──────────────────────────

Deno.test(
  "generate-payment flow: caller without JWT is rejected before any DB call",
  async () => {
    // Replicate the exact first lines of generate-payment handler
    const req = new Request("http://localhost/generate-payment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caso_id: "case-uuid" }),
    });

    const sb = makeMockSb({ jwtValid: false });
    const caller = await getCallerContext(req, sb);

    // This is the exact guard in generate-payment:
    // if (!caller.ok) return errorResponse(caller.error, caller.status);
    assertEquals(caller.ok, false);
    assertEquals((caller as { status: number }).status, 401);
  },
);

// ─── Combined flow: send-to-zapsign 403 simulation ───────────────────────────

Deno.test(
  "send-to-zapsign flow: agreement from different tenant is rejected",
  () => {
    // Caller from tenant-A tries to access agreement owned by tenant-B
    const callerTenantId = "tenant-A";
    const agreementTenantId = "tenant-B";

    // Exact logic from send-to-zapsign:
    // const ownershipErr = assertTenantOwnership(agreement.tenant_id, tenantId, "acordo");
    const ownershipErr = assertTenantOwnership(
      agreementTenantId,
      callerTenantId,
      "acordo",
    );

    assertNotEquals(ownershipErr, null);
    assertEquals(ownershipErr!.status, 403);
  },
);

Deno.test(
  "send-to-zapsign flow: agreement from same tenant is allowed",
  () => {
    const callerTenantId = "tenant-A";
    const agreementTenantId = "tenant-A"; // same

    const ownershipErr = assertTenantOwnership(
      agreementTenantId,
      callerTenantId,
      "acordo",
    );

    assertEquals(ownershipErr, null);
  },
);
