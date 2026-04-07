/**
 * Módulo de captura de erros para Edge Functions (Deno/Supabase)
 *
 * O Sentry não tem SDK nativo para Deno, então usamos HTTP direto.
 *
 * CONFIGURAÇÃO:
 * 1. No Supabase Dashboard → Settings → Edge Functions → Secrets
 * 2. Adicione: SENTRY_DSN_EDGE = https://SEU_DSN@sentry.io/ID_EDGE
 * 3. Pronto — todos os erros capturados via guardedHandler serão enviados
 */

interface SentryPayload {
  exception: {
    values: Array<{
      type: string;
      value: string;
      stacktrace?: { frames: Array<{ filename: string; lineno: number; function: string }> };
    }>;
  };
  level: "error" | "warning" | "info";
  extra?: Record<string, unknown>;
  tags?: Record<string, string>;
  timestamp: number;
  platform: string;
  server_name: string;
}

function parseDSN(dsn: string) {
  try {
    const url = new URL(dsn);
    const key = url.username;
    const projectId = url.pathname.replace("/", "");
    const host = url.hostname;
    return { key, projectId, host };
  } catch {
    return null;
  }
}

/**
 * Envia um erro para o Sentry via HTTP (fire and forget)
 */
export async function captureEdgeException(
  error: Error,
  context?: {
    functionName?: string;
    action?: string;
    tenantId?: string;
    entityId?: string;
    extra?: Record<string, unknown>;
  }
) {
  const dsn = Deno.env.get("SENTRY_DSN_EDGE");
  if (!dsn) return;

  const parsed = parseDSN(dsn);
  if (!parsed) return;

  const payload: SentryPayload = {
    exception: {
      values: [
        {
          type: error.name || "Error",
          value: error.message || "Unknown error",
        },
      ],
    },
    level: "error",
    extra: {
      ...context?.extra,
      functionName: context?.functionName,
      action: context?.action,
      tenantId: context?.tenantId,
      entityId: context?.entityId,
    },
    tags: {
      runtime: "deno-supabase-edge",
      ...(context?.functionName && { function: context.functionName }),
    },
    timestamp: Date.now() / 1000,
    platform: "node",
    server_name: "supabase-edge-functions",
  };

  try {
    await fetch(
      `https://${parsed.host}/api/${parsed.projectId}/store/`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${parsed.key}`,
        },
        body: JSON.stringify(payload),
      }
    );
  } catch {
    // Fire and forget — não bloquear a Edge Function se Sentry falhar
  }
}
