import type { RealtimeChannel } from "@supabase/supabase-js";

/**
 * Realtime WebSocket só conecta se a variável for exatamente a string "true".
 * Ausente, "false", "0", etc. → desligado (comportamento de estabilização em produção).
 * Vite injeta apenas prefixo VITE_* no import.meta.env no momento do build (Vercel).
 */
export function isSupabaseRealtimeEnabled(): boolean {
  return import.meta.env.VITE_SUPABASE_ENABLE_REALTIME === "true";
}

let didLogRealtimeConfig = false;

export function logSupabaseRealtimeConfigOnce(): void {
  if (didLogRealtimeConfig) return;
  didLogRealtimeConfig = true;
  const raw = import.meta.env.VITE_SUPABASE_ENABLE_REALTIME;
  if (isSupabaseRealtimeEnabled()) {
    console.info(
      "[Supabase] Realtime WebSocket habilitado (VITE_SUPABASE_ENABLE_REALTIME=true). Postgres e Auth via HTTP não são afetados.",
    );
    return;
  }
  console.info(
    `[Supabase] Realtime WebSocket desabilitado por configuração (valor efetivo: ${JSON.stringify(
      raw,
    )}; defina VITE_SUPABASE_ENABLE_REALTIME=true no build da Vercel para ativar). Usando apenas REST/RPC — sem canais postgres_changes.`,
  );
}

/** Canal in-memory: não chama connect() nem abre WebSocket. removeChannel/unsubscribe seguem seguros. */
export function createDisabledRealtimeChannelStub(): RealtimeChannel {
  const stub = {
    on: () => stub,
    subscribe: () => stub as unknown as RealtimeChannel,
    unsubscribe: async () => "ok" as const,
    teardown: () => {},
  };
  return stub as unknown as RealtimeChannel;
}
