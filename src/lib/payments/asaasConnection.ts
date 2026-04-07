export interface AsaasConnectionFeedback {
  status: "success" | "error";
  message: string;
}

function asaasCredentialSourceLabel(source: unknown) {
  return source === "provided" ? "informada agora" : "salva";
}

export function normalizeAsaasConnectionResult(
  data: unknown,
  invokeError?: { message?: string | null } | null,
): AsaasConnectionFeedback {
  if (invokeError?.message) {
    return {
      status: "error",
      message: invokeError.message,
    };
  }

  if (!data || typeof data !== "object") {
    return {
      status: "error",
      message: "Resposta inválida ao testar a conexão com o Asaas.",
    };
  }

  const payload = data as Record<string, unknown>;
  const credentialLabel = asaasCredentialSourceLabel(payload.credential_source);
  const detail = typeof payload.detail === "string" && payload.detail.trim().length > 0
    ? payload.detail
    : null;

  if (payload.success === true) {
    return {
      status: "success",
      message: `Conexão Asaas validada com a credencial ${credentialLabel}.`,
    };
  }

  return {
    status: "error",
    message: detail || `Falha ao validar a credencial ${credentialLabel}.`,
  };
}
