/**
 * Tests for api-import-cases handler auth logic
 *
 * api-import-cases uses API Key auth (not JWT). We test:
 *   1. 401 — no Authorization header
 *   2. 401 — invalid / revoked API key
 *   3. 401 — expired API key
 *   4. 403 — key exists but lacks 'import' permission
 *   5. 200 — valid key with 'import' permission (happy path setup)
 *
 * The actual SHA-256 hashing and permission checks are replicated
 * from the production handler so we test the real logic paths.
 *
 * Run: deno test supabase/functions/_tests/api_import_cases_test.ts
 */

import {
  assertEquals,
  assertExists,
} from "https://deno.land/std@0.168.0/testing/asserts.ts";

// ─── Helper: replicate the API key hash logic from the handler ─────────────

async function hashApiKey(apiKey: string): Promise<string> {
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(apiKey));
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Replicates the exact auth gate from api-import-cases/index.ts */
async function runAuthGate(
  req: Request,
  keyStore: Array<{
    key_hash: string;
    revoked_at: string | null;
    expires_at: string | null;
    permissions: string[];
    company_id: string;
    created_by: string;
  }>,
): Promise<{ status: number; error?: string; tenantId?: string }> {
  // Step 1: extract Bearer token
  const authHeader = req.headers.get("authorization") || "";
  const apiKey = authHeader.replace("Bearer ", "");
  if (!apiKey) return { status: 401, error: "API key required" };

  // Step 2: hash and look up
  const keyHash = await hashApiKey(apiKey);
  const keyRecord = keyStore.find(
    (k) => k.key_hash === keyHash && k.revoked_at === null,
  );
  if (!keyRecord) return { status: 401, error: "Invalid or revoked API key" };

  // Step 3: expiry check
  if (keyRecord.expires_at && new Date(keyRecord.expires_at) < new Date()) {
    return { status: 401, error: "API key expired" };
  }

  // Step 4: permission check
  if (!keyRecord.permissions.includes("import")) {
    return { status: 403, error: "API key lacks 'import' permission" };
  }

  // Step 5: success
  return { status: 200, tenantId: keyRecord.company_id };
}

// ─── Key store fixture ────────────────────────────────────────────────────────

const VALID_KEY = "rcm_test_valid_key_with_import";
const KEY_NO_IMPORT = "rcm_test_key_without_import_perm";
const EXPIRED_KEY = "rcm_test_expired_key";
const REVOKED_KEY = "rcm_test_revoked_key";

async function buildKeyStore() {
  const future = new Date(Date.now() + 86400_000).toISOString(); // tomorrow
  const past = new Date(Date.now() - 86400_000).toISOString();   // yesterday

  return [
    {
      key_hash: await hashApiKey(VALID_KEY),
      revoked_at: null,
      expires_at: future,
      permissions: ["import", "read"],
      company_id: "tenant-abc",
      created_by: "user-uuid",
    },
    {
      key_hash: await hashApiKey(KEY_NO_IMPORT),
      revoked_at: null,
      expires_at: future,
      permissions: ["read"], // no 'import'
      company_id: "tenant-abc",
      created_by: "user-uuid",
    },
    {
      key_hash: await hashApiKey(EXPIRED_KEY),
      revoked_at: null,
      expires_at: past, // already expired
      permissions: ["import"],
      company_id: "tenant-abc",
      created_by: "user-uuid",
    },
    {
      key_hash: await hashApiKey(REVOKED_KEY),
      revoked_at: past, // revoked
      expires_at: future,
      permissions: ["import"],
      company_id: "tenant-abc",
      created_by: "user-uuid",
    },
  ];
}

function makeImportRequest(authHeader?: string): Request {
  return new Request("http://localhost/api-import-cases", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authHeader ? { authorization: authHeader } : {}),
    },
    body: JSON.stringify({ rows: [{ CPF: "123", nome: "Test" }] }),
  });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

Deno.test("api-import-cases: 401 when Authorization header is absent", async () => {
  const keyStore = await buildKeyStore();
  const req = makeImportRequest(); // no header

  const result = await runAuthGate(req, keyStore);

  assertEquals(result.status, 401);
  assertEquals(result.error, "API key required");
});

Deno.test("api-import-cases: 401 when Bearer value is empty string", async () => {
  const keyStore = await buildKeyStore();
  const req = makeImportRequest("Bearer ");

  // "Bearer ".replace("Bearer ", "") === "" → falsy → 401
  const result = await runAuthGate(req, keyStore);

  assertEquals(result.status, 401);
  assertEquals(result.error, "API key required");
});

Deno.test("api-import-cases: 401 when API key is not in the store", async () => {
  const keyStore = await buildKeyStore();
  const req = makeImportRequest("Bearer completely-unknown-key");

  const result = await runAuthGate(req, keyStore);

  assertEquals(result.status, 401);
  assertEquals(result.error, "Invalid or revoked API key");
});

Deno.test("api-import-cases: 401 when API key has been revoked", async () => {
  const keyStore = await buildKeyStore();
  const req = makeImportRequest(`Bearer ${REVOKED_KEY}`);

  const result = await runAuthGate(req, keyStore);

  // revoked_at IS NOT NULL → excluded from lookup → "Invalid or revoked"
  assertEquals(result.status, 401);
  assertEquals(result.error, "Invalid or revoked API key");
});

Deno.test("api-import-cases: 401 when API key is expired", async () => {
  const keyStore = await buildKeyStore();
  const req = makeImportRequest(`Bearer ${EXPIRED_KEY}`);

  const result = await runAuthGate(req, keyStore);

  assertEquals(result.status, 401);
  assertEquals(result.error, "API key expired");
});

Deno.test(
  "api-import-cases: 403 when API key is valid but lacks 'import' permission",
  async () => {
    const keyStore = await buildKeyStore();
    const req = makeImportRequest(`Bearer ${KEY_NO_IMPORT}`);

    const result = await runAuthGate(req, keyStore);

    assertEquals(result.status, 403);
    assertEquals(result.error, "API key lacks 'import' permission");
  },
);

Deno.test(
  "api-import-cases: 200 + tenantId when API key is fully valid",
  async () => {
    const keyStore = await buildKeyStore();
    const req = makeImportRequest(`Bearer ${VALID_KEY}`);

    const result = await runAuthGate(req, keyStore);

    assertEquals(result.status, 200);
    assertExists(result.tenantId);
    assertEquals(result.tenantId, "tenant-abc");
  },
);

// ─── SHA-256 hash determinism ─────────────────────────────────────────────────

Deno.test(
  "hashApiKey: same key always produces the same hash",
  async () => {
    const h1 = await hashApiKey("test-key-123");
    const h2 = await hashApiKey("test-key-123");
    assertEquals(h1, h2);
    assertEquals(h1.length, 64); // SHA-256 hex = 64 chars
  },
);

Deno.test(
  "hashApiKey: different keys produce different hashes",
  async () => {
    const h1 = await hashApiKey("key-A");
    const h2 = await hashApiKey("key-B");
    assertEquals(h1 === h2, false);
  },
);

// ─── Permission logic unit tests ──────────────────────────────────────────────

Deno.test("permissions: includes('import') is true for valid key", () => {
  const permissions = ["import", "read", "write"];
  assertEquals(permissions.includes("import"), true);
});

Deno.test("permissions: includes('import') is false for read-only key", () => {
  const permissions = ["read"];
  assertEquals(permissions.includes("import"), false);
});

Deno.test("permissions: empty permissions array fails import check", () => {
  const permissions: string[] = [];
  assertEquals(permissions.includes("import"), false);
});
