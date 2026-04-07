/**
 * Contratos e políticas da Júlia IA usados no front e como base de testes de regressão.
 * Não importar runtime Deno aqui.
 */

/**
 * ai-agent (path interno): aceita service role OU JWT de usuário com role autorizada.
 * Service role: Bearer === serviceRoleKey → autorizado imediatamente.
 * JWT de usuário: validado no backend via getCallerContext + assertDispatchRole.
 */
export function isAiAgentInternalCallAuthorized(
  authorizationHeader: string | null | undefined,
  serviceRoleKey: string,
): boolean {
  const h = authorizationHeader ?? "";
  // Service role check (frontend never uses this — kept for server-to-server)
  return h === `Bearer ${serviceRoleKey}`;
}

/** Error codes returned by ai-agent internal dispatch. */
export type JuliaDispatchErrorCode =
  | "unauthorized"
  | "unauthorized_role"
  | "cross_tenant_forbidden"
  | "case_not_found"
  | "missing_params"
  | "human_acknowledgment_required";

/** Caso carregado com .eq("tenant_id", bodyTenantId): se ids divergem, o caso não deve ser exposto. */
export function caseRowMatchesTenant(caseTenantId: string | undefined | null, requestTenantId: string): boolean {
  if (!caseTenantId) return false;
  return caseTenantId === requestTenantId;
}

export interface ParsedAiAgentBody {
  ok?: boolean;
  /**
   * Só no disparo manual (`__SYSTEM_INITIATE__`): quando presente e `false`, a mensagem não foi
   * entregue ao WhatsApp apesar de `ok === true` (evita “sucesso falso” na UI).
   */
  dispatch_ok?: boolean;
  /** Presente nas respostas do disparo manual: usar nos Edge Logs do `ai-agent`. */
  correlation_id?: string;
  /** Legado: disparo bloqueado por sessão ativa sem confirmação humana (deploys antigos podiam vir com ok:true). */
  skipped?: string;
  ignored?: string;
  note?: string;
  /** Código estável (snake_case) quando ok === false ou evento de negócio. */
  error?: string | null;
  /** Texto PT-BR para logs e UI; pode coexistir com payloads legados. */
  message?: string | null;
  handoff?: boolean;
  trigger?: string;
  response?: string;
  details?: Record<string, unknown>;
}

export function parseAiAgentResponseBody(raw: unknown): ParsedAiAgentBody | null {
  if (!raw || typeof raw !== "object") return null;
  return raw as ParsedAiAgentBody;
}

/** Respostas documentadas do lock de conversation_session / duplicata. */
export function isSessionHardIgnored(body: ParsedAiAgentBody | null): boolean {
  return body?.ignored === "session_locked";
}

export function isSessionCreateFailedNote(body: ParsedAiAgentBody | null): boolean {
  return body?.error === "session_create_failed" || body?.note === "session_failed";
}

export function isCaseNotFoundNote(body: ParsedAiAgentBody | null): boolean {
  return body?.error === "case_not_found" || body?.note === "case_not_found";
}

export function isAgentInactiveNote(body: ParsedAiAgentBody | null): boolean {
  return body?.error === "agent_inactive" || body?.note === "agent_inactive";
}

/** ok === false ou erro explícito no envelope novo. */
export function isJuliaEnvelopeFailure(body: ParsedAiAgentBody | null): boolean {
  if (!body) return false;
  if (body.ok === false) return true;
  return body.error != null && body.error !== "";
}

/**
 * Disparo manual: `ok === true` com `dispatch_ok === false` indica resposta gerada sem entrega confirmada.
 */
export function isJuliaDispatchDeliveryIncomplete(body: ParsedAiAgentBody | null): boolean {
  if (!body || body.ok !== true) return false;
  if (body.dispatch_ok === false) return true;
  if (body.skipped === "active_session_exists") return true;
  return false;
}

export function getJuliaResponseMessage(body: ParsedAiAgentBody | null): string | null {
  if (!body?.message) return null;
  return String(body.message);
}

/** Mensagem amigável para toast após invoke bem-sucedido em HTTP mas corpo com falha de negócio. */
export function humanizeJuliaBusinessFailure(body: ParsedAiAgentBody | null): string {
  if (body?.ok === true && body.skipped === "active_session_exists") {
    return getJuliaResponseMessage(body) || "Disparo não enviado: já existe sessão ativa (confirmação humana necessária no CRM).";
  }
  if (body?.ok === true && body.dispatch_ok === false) {
    return getJuliaResponseMessage(body) || "A resposta foi preparada mas o envio pelo WhatsApp falhou.";
  }
  return getJuliaResponseMessage(body) || body?.error || "Operação não concluída.";
}

/** Fase exibida na UI: alinhar listagens (negotiation_phase) com estado canônico (current_phase). */
export function coalesceAiPhaseForUi(
  negotiationPhase: number | null | undefined,
  currentPhase: number | null | undefined,
): number | null {
  if (negotiationPhase != null && Number.isFinite(negotiationPhase)) return negotiationPhase;
  if (currentPhase != null && Number.isFinite(currentPhase)) return currentPhase;
  return null;
}

/** Heurística: devedor sem telefone utilizável para WhatsApp (validação backend / dados). */
export function isDebtorPhoneMissing(phonePrimary: string | null | undefined): boolean {
  const d = (phonePrimary ?? "").replace(/\D/g, "");
  return d.length < 10;
}

/**
 * Política de retentativa desejada para envio Z-API (ai-agent ainda usa fetch único — teste fixa o contrato).
 */
export function shouldRetryZapiHttpSend(
  attemptIndex: number,
  maxAttempts: number,
  status: number | null,
  isNetworkError: boolean,
): boolean {
  if (attemptIndex >= maxAttempts) return false;
  if (isNetworkError || status === null) return true;
  if (status === 429) return true;
  if (status >= 500) return true;
  return false;
}

/** Mensagens amigáveis ao usuário do CRM após invoke da função (corpo HTTP muitas vezes 4xx/5xx com JSON). */
export function humanizeJuliaDispatchError(message: string | undefined | null, httpStatus?: number): string {
  const m = (message ?? "").trim();
  if (!m) {
    return httpStatus === 401
      ? "Sem autorização para acionar a Júlia. Verifique a sessão ou contate o suporte."
      : "Não foi possível acionar a Júlia. Tente novamente.";
  }
  if (/failed to fetch|networkerror|load failed/i.test(m)) {
    return "Rede indisponível. Verifique sua conexão e tente novamente.";
  }
  if (/edge function.*non-2xx|non-2xx status code/i.test(m)) {
    return "Serviço da Júlia retornou erro. Tente novamente em instantes.";
  }
  // Map structured error codes to user-friendly messages
  if (/unauthorized_role/i.test(m)) {
    return "Seu perfil não tem permissão para disparar a Júlia.";
  }
  if (/cross_tenant_forbidden/i.test(m)) {
    return "Este caso não pertence ao seu escritório.";
  }
  if (m === "invoke_failed") {
    return "Falha na comunicação com a IA. Tente novamente.";
  }
  if (m === "dispatch_failed") {
    return "Falha no disparo. Tente novamente em instantes.";
  }
  if (m === "exception") {
    return "Erro inesperado. Tente novamente.";
  }
  return m;
}
