import { assertEquals } from "https://deno.land/std@0.168.0/testing/asserts.ts";

import {
  buildAiAgentDispatchPayload,
  extractAiAgentDispatchError,
  normalizeAiAgentDispatchPayload,
} from "../_shared/ai-agent-dispatch.ts";

Deno.test("normalizeAiAgentDispatchPayload accepts snake_case contract", () => {
  const normalized = normalizeAiAgentDispatchPayload({
    case_id: "case-1",
    message: "Oi",
    channel: "whatsapp",
    tenant_id: "tenant-1",
    human_acknowledged: true,
  });

  assertEquals(normalized.case_id, "case-1");
  assertEquals(normalized.tenant_id, "tenant-1");
  assertEquals(normalized.human_acknowledged, true);
});

Deno.test("normalizeAiAgentDispatchPayload preserves backward compatibility with camelCase", () => {
  const normalized = normalizeAiAgentDispatchPayload({
    caseId: "case-legacy",
    message: "Oi",
    channel: "whatsapp",
    tenantId: "tenant-legacy",
    humanAcknowledged: true,
  });

  assertEquals(normalized.case_id, "case-legacy");
  assertEquals(normalized.tenant_id, "tenant-legacy");
  assertEquals(normalized.human_acknowledged, true);
});

Deno.test("queue dispatch payload includes tenant and snake_case fields expected by ai-agent", () => {
  const payload = buildAiAgentDispatchPayload({
    id: "queue-row-1",
    tenant_id: "tenant-queue",
    case_id: null,
    message_content: "Preciso negociar",
    channel: null,
    sender_phone: "5564999955136",
  }, "case-resolved");

  const normalized = normalizeAiAgentDispatchPayload(payload);

  assertEquals(normalized.case_id, "case-resolved");
  assertEquals(normalized.message, "Preciso negociar");
  assertEquals(normalized.channel, "whatsapp");
  assertEquals(normalized.tenant_id, "tenant-queue");
  assertEquals(normalized.message_id, "queue-row-1");
  assertEquals(normalized.sender_phone, "5564999955136");
  assertEquals(normalized.from_queue, true);
});

Deno.test("extractAiAgentDispatchError surfaces business failure envelopes", () => {
  const error = extractAiAgentDispatchError({
    ok: false,
    error: "missing_params",
    message: "Informe case_id, message e tenant_id.",
  });

  assertEquals(error, "Informe case_id, message e tenant_id.");
});
