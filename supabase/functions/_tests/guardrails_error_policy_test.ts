import { assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";

import { shouldReturnOkOnUnhandledError } from "../_shared/guardrails.ts";

Deno.test("external webhook without Authorization keeps soft-fail 200 policy", () => {
  const req = new Request("https://example.com/functions/v1/ai-agent", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });

  assertEquals(shouldReturnOkOnUnhandledError("ai-agent", req), true);
});

Deno.test("internal ai-agent call with Authorization returns real HTTP error", () => {
  const req = new Request("https://example.com/functions/v1/ai-agent", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer token",
    },
  });

  assertEquals(shouldReturnOkOnUnhandledError("ai-agent", req), false);
});

Deno.test("process-message-queue never masks unhandled errors with 200", () => {
  const req = new Request("https://example.com/functions/v1/process-message-queue", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer service-role",
    },
  });

  assertEquals(shouldReturnOkOnUnhandledError("process-message-queue", req), false);
});
