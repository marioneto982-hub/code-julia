import * as Sentry from "@sentry/react";

/**
 * Inicializa o Sentry para monitoramento de erros em produção.
 *
 * PASSO A PASSO para configurar:
 * 1. Crie uma conta gratuita em https://sentry.io/signup/
 * 2. Crie um projeto "React" (Browser JavaScript)
 * 3. Copie o DSN gerado
 * 4. Adicione no .env: VITE_SENTRY_DSN=https://SEU_DSN@sentry.io/ID
 * 5. Rode npm install && npm run build
 */
export function initSentry() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;

  if (!dsn) {
    console.warn("[Sentry] VITE_SENTRY_DSN não configurado. Monitoramento de erros desabilitado.");
    return;
  }

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    // Captura 20% das transações para performance (ajuste conforme necessário)
    tracesSampleRate: import.meta.env.MODE === "production" ? 0.2 : 1.0,
    // Session Replay — captura 10% das sessões para replay de bugs
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration(),
    ],
    // Não enviar em dev local
    enabled: import.meta.env.MODE === "production",
    // Filtrar eventos que não são úteis
    beforeSend(event) {
      // Ignorar erros de rede genéricos (já tratados pelo React Query)
      if (event.exception?.values?.[0]?.value?.includes("Failed to fetch")) {
        return null;
      }
      return event;
    },
  });
}

/**
 * Captura exceção manualmente (para use em catch blocks)
 */
export function captureError(error: Error, context?: Record<string, unknown>) {
  if (import.meta.env.VITE_SENTRY_DSN) {
    Sentry.captureException(error, { extra: context });
  }
  console.error("[RecuperaCRM Error]", error, context);
}

/**
 * Identifica o usuário logado no Sentry para rastrear erros por usuário
 */
export function setSentryUser(user: { id: string; email?: string; role?: string }) {
  if (!import.meta.env.VITE_SENTRY_DSN) return;
  Sentry.setUser({
    id: user.id,
    email: user.email,
    role: user.role,
  } as any);
}

/**
 * Limpa dados do usuário ao fazer logout
 */
export function clearSentryUser() {
  if (!import.meta.env.VITE_SENTRY_DSN) return;
  Sentry.setUser(null);
}

export { Sentry };
