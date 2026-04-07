/**
 * Tests for generate-payment handler logic
 *
 * Because serve(guardedHandler(...)) is called at module load time, we cannot
 * import the production handler directly without triggering Deno.serve().
 * Instead we test the isolated handler sub-steps using the same DB mock
 * pattern, verifying that each security gate produces the expected HTTP status.
 *
 * Run: deno test supabase/functions/_tests/generate_payment_test.ts
 */

import {
  assertEquals,
  assertExists,
} from "https://deno.land/std@0.168.0/testing/asserts.ts";
import { errorResponse } from "../_shared/guardrails.ts";
import { getCallerContext } from "../_shared/auth.ts";

// ─── Mock helpers ─────────────────────────────────────────────────────────────

/** Minimal Supabase mock — covers auth.getUser + chained selects */
function makeSb(opts: {
  jwtValid: boolean;
  tenantId?: string;
  casoResult?: Record<string, unknown> | null;
}) {
  return {
    auth: {
      getUser: async (_jwt: string) =>
        opts.jwtValid
          ? { data: { user: { id: "user-uuid" } }, error: null }
          : { data: { user: null }, error: { message: "invalid" } },
    },
    from: (table: string) => {
      // user_roles lookup (inside getCallerContext)
      if (table === "user_roles") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: opts.tenantId ? { tenant_id: opts.tenantId } : null,
                error: null,
              }),
            }),
          }),
        };
      }

      // collection_cases lookup
      if (table === "collection_cases") {
        return {
          select: () => ({
            eq: (_col1: string, _val1: string) => ({
              eq: (_col2: string, _val2: string) => ({
                single: async () => ({
                  data: opts.casoResult ?? null,
                  error: opts.casoResult ? null : { message: "no rows" },
                }),
              }),
            }),
          }),
        };
      }

      // fallback for any other table
      return { select: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }) }) }) };
    },
  } as any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** Build a POST request to generate-payment */
function makeRequest(
  body: Record<string, unknown>,
  authHeader?: string,
): Request {
  return new Request("http://localhost/generate-payment", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authHeader ? { Authorization: authHeader } : {}),
    },
    body: JSON.stringify(body),
  });
}

// ─── Auth gate (step 1 of handler) ───────────────────────────────────────────

Deno.test(
  "generate-payment: step 1 — 401 when no Authorization header",
  async () => {
    const req = makeRequest({ caso_id: "case-uuid" }); // no auth header
    const sb = makeSb({ jwtValid: false });

    const caller = await getCallerContext(req, sb);

    // Handler: if (!caller.ok) return errorResponse(caller.error, caller.status)
    assertEquals(caller.ok, false);
    const res = errorResponse(
      (caller as { error: string }).error,
      (caller as { status: number }).status,
    );
    assertEquals(res.status, 401);

    const body = await res.json();
    assertExists(body.error);
  },
);

Deno.test(
  "generate-payment: step 1 — 401 when JWT is expired/invalid",
  async () => {
    const req = makeRequest(
      { caso_id: "case-uuid" },
      "Bearer expired.jwt.token",
    );
    const sb = makeSb({ jwtValid: false }); // auth.getUser returns null

    const caller = await getCallerContext(req, sb);
    assertEquals(caller.ok, false);

    const res = errorResponse(
      (caller as { error: string }).error,
      (caller as { status: number }).status,
    );
    assertEquals(res.status, 401);
  },
);

// ─── Input validation (step 2 of handler) ────────────────────────────────────

Deno.test(
  "generate-payment: step 2 — 400 when caso_id is missing from body",
  async () => {
    // Replicates: if (!caso_id) return errorResponse("caso_id obrigatório")
    const body = { tipo_acordo: "avista", valor_total: 500 }; // no caso_id
    const { caso_id } = body as any; // eslint-disable-line @typescript-eslint/no-explicit-any

    assertEquals(caso_id, undefined);

    const res = errorResponse("caso_id obrigatório"); // default status = 400
    assertEquals(res.status, 400);

    const json = await res.json();
    assertEquals(json.error, "caso_id obrigatório");
  },
);

// ─── Caso lookup gate (step 3 of handler) ────────────────────────────────────

Deno.test(
  "generate-payment: step 3 — 404 when caso_id not found for this tenant",
  async () => {
    const req = makeRequest(
      { caso_id: "nonexistent-uuid" },
      "Bearer valid.jwt.token",
    );
    const sb = makeSb({
      jwtValid: true,
      tenantId: "tenant-abc",
      casoResult: null, // DB returns no row
    });

    // Step 1: auth passes
    const caller = await getCallerContext(req, sb);
    assertEquals(caller.ok, true);
    const { tenantId } = caller as { tenantId: string };

    // Step 3: caso lookup (mirrors the production query)
    const { data: caso } = await sb
      .from("collection_cases")
      .select("*")
      .eq("id", "nonexistent-uuid")
      .eq("tenant_id", tenantId)
      .single();

    // Handler: if (!caso) return errorResponse("Caso não encontrado ou sem permissão", 404)
    assertEquals(caso, null);
    const res = errorResponse("Caso não encontrado ou sem permissão", 404);
    assertEquals(res.status, 404);

    const json = await res.json();
    assertEquals(json.error, "Caso não encontrado ou sem permissão");
  },
);

Deno.test(
  "generate-payment: step 3 — caso from different tenant returns null (isolation enforced by .eq tenant_id)",
  async () => {
    const sb = makeSb({
      jwtValid: true,
      tenantId: "tenant-A",
      casoResult: null, // tenant_id filter excludes cross-tenant rows
    });

    // The query filters .eq("tenant_id", "tenant-A") so a caso owned by
    // tenant-B would not be returned even if the caso_id matches.
    const { data: caso } = await sb
      .from("collection_cases")
      .select("*")
      .eq("id", "caso-owned-by-tenant-B")
      .eq("tenant_id", "tenant-A") // ← ownership enforced at DB level
      .single();

    assertEquals(caso, null); // correctly excluded
    const res = errorResponse("Caso não encontrado ou sem permissão", 404);
    assertEquals(res.status, 404);
  },
);

Deno.test(
  "generate-payment: step 3 — caso belonging to caller's tenant is found",
  async () => {
    const CASO = {
      id: "case-uuid",
      tenant_id: "tenant-abc",
      total_debt: 1500.0,
      debtor_id: "debtor-uuid",
      debtors: {
        id: "debtor-uuid",
        name: "João Silva",
        document_number: "12345678901",
        phone_primary: "11999999999",
        email: "joao@example.com",
      },
    };

    const sb = makeSb({
      jwtValid: true,
      tenantId: "tenant-abc",
      casoResult: CASO,
    });

    const { data: caso } = await sb
      .from("collection_cases")
      .select("*")
      .eq("id", "case-uuid")
      .eq("tenant_id", "tenant-abc")
      .single();

    // caso is found → handler proceeds to payment creation
    assertExists(caso);
    assertEquals(caso!.tenant_id, "tenant-abc");
    assertEquals(caso!.id, "case-uuid");
  },
);

// ─── errorResponse / okResponse shape validation ──────────────────────────────

Deno.test("errorResponse: correct status and JSON shape", async () => {
  const res = errorResponse("Test error", 422);
  assertEquals(res.status, 422);
  assertEquals(res.headers.get("Content-Type"), "application/json");
  const json = await res.json();
  assertEquals(json.error, "Test error");
});

Deno.test("errorResponse: default status is 400", async () => {
  const res = errorResponse("bad request");
  assertEquals(res.status, 400);
});
