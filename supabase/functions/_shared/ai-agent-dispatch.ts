export interface MessageQueueDispatchRow {
  id?: string | null;
  tenant_id: string;
  debtor_id?: string | null;
  case_id?: string | null;
  message_id?: string | null;
  message_content: string;
  channel?: string | null;
  sender_phone?: string | null;
}

export interface NormalizedAiAgentDispatchPayload {
  case_id: string | null;
  message: string | null;
  channel: string | null;
  tenant_id: string | null;
  message_id: string | null;
  sender_phone: string | null;
  from_queue: boolean;
  human_acknowledged: boolean;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function pickString(...values: unknown[]): string | null {
  for (const value of values) {
    const normalized = asNonEmptyString(value);
    if (normalized) return normalized;
  }
  return null;
}

export function normalizeAiAgentDispatchPayload(rawBody: Record<string, unknown>): NormalizedAiAgentDispatchPayload {
  return {
    case_id: pickString(rawBody.case_id, rawBody.caseId),
    message: pickString(rawBody.message),
    channel: pickString(rawBody.channel, rawBody.message_channel, rawBody.messageChannel),
    tenant_id: pickString(rawBody.tenant_id, rawBody.tenantId),
    message_id: pickString(rawBody.message_id, rawBody.messageId),
    sender_phone: pickString(rawBody.sender_phone, rawBody.senderPhone),
    from_queue: rawBody.from_queue === true || rawBody.fromQueue === true,
    human_acknowledged: rawBody.human_acknowledged === true || rawBody.humanAcknowledged === true,
  };
}

export function buildAiAgentDispatchPayload(
  msg: MessageQueueDispatchRow,
  resolvedCaseId: string,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    case_id: resolvedCaseId,
    message: msg.message_content,
    channel: msg.channel || "whatsapp",
    tenant_id: msg.tenant_id,
    from_queue: true,
  };

  const messageId = msg.message_id || msg.id || null;
  if (messageId) payload.message_id = messageId;
  if (msg.sender_phone) payload.sender_phone = msg.sender_phone;

  return payload;
}

function firstString(values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }
  return null;
}

export function extractAiAgentDispatchError(result: unknown): string | null {
  if (!result || typeof result !== "object") return null;

  const payload = result as Record<string, unknown>;
  if (payload.ok === false) {
    return firstString([payload.message, payload.error, payload.detail]) || "ai-agent returned ok=false";
  }

  if (payload.success === false) {
    return firstString([payload.detail, payload.message, payload.error]) || "ai-agent returned success=false";
  }

  if (typeof payload.error === "string" && payload.error.trim().length > 0 && payload.ok !== true) {
    return payload.error;
  }

  return null;
}
