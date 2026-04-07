/**
 * Contrato estável de JSON da Júlia (ai-agent).
 * Campos: ok, error (string | null), message (string | null PT-BR), details? (objeto)
 * Campos legados (note, ignored, etc.) podem coexistir em details.legacy.
 * Em `internal_error_handled`, o corpo inclui correlation_id (UUID) e error_type (nome do Error) para suporte.
 */

export const JULIA_IA_MESSAGES: Record<string, string> = {
  missing_params: "Informe case_id, message e tenant_id.",
  /** Disparo manual (__SYSTEM_INITIATE__) via JWT: exige confirmação explícita no corpo da requisição. */
  human_acknowledgment_required:
    "Confirmação humana obrigatória para este disparo. Use a tela de disparo ou envie human_acknowledged: true após revisão.",
  unauthorized: "Chamada não autorizada. Token inválido ou ausente.",
  /** Reservado: não retornado até existir checagem de perfil no ai-agent. */
  unauthorized_role: "Perfil não autorizado a disparar a Júlia.",
  cross_tenant_forbidden: "Este caso não pertence ao tenant informado.",
  case_not_found: "Caso não encontrado ou inacessível para este tenant.",
  agent_inactive: "Agente de IA inativo para este escritório.",
  session_create_failed: "Não foi possível abrir a sessão da Júlia. Tente novamente.",
  idempotency_insert_failed: "Falha ao registrar idempotência da mensagem. Tente novamente.",
  active_session_exists: "Outra requisição está processando esta conversa. Aguarde o término.",
  debtor_no_phone: "Número de telefone inválido ou ausente no evento.",
  whatsapp_send_failed: "A resposta foi preparada mas o envio pelo WhatsApp falhou.",
  internal_error_handled: "Erro interno tratado; pode ter sido enviada mensagem de contingência.",
  lock_denied_restart: "Não foi possível retomar o processamento após reinício da sessão.",
};

/**
 * @param humanMessage - texto PT para UI/logs. Use `undefined` para não sobrescrever `message` vindo de `extra` (ex.: handoff).
 * @param humanMessage null - força `message: null` no JSON.
 */
export function juliaEnvelope(
  ok: boolean,
  error: string | null,
  humanMessage: string | null | undefined,
  extra: Record<string, unknown> = {},
  details?: Record<string, unknown>,
): Record<string, unknown> {
  const body: Record<string, unknown> = { ok, error, ...extra };
  if (humanMessage !== undefined) body.message = humanMessage;
  else if (!("message" in body)) body.message = null;
  if (details !== undefined) body.details = details;
  return body;
}

export function juliaJson(
  cors: Record<string, string>,
  status: number,
  body: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}
