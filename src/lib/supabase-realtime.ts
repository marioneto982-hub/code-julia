import type { RealtimeChannel } from "@supabase/supabase-js";

/**
 * Realtime WebSocket: **ligado por padrão**; desliga apenas se a variável for exatamente "false".
 * Para desligar (ex.: depuração ou ambiente sem WS), defina VITE_SUPABASE_ENABLE_REALTIME=false no build.
 */
export function isSupabaseRealtimeEnabled(): boolean {
  return import.meta.env.VITE_SUPABASE_ENABLE_REALTIME !== "false";
}

let didLogRealtimeConfig = false;

export function logSupabaseRealtimeConfigOnce(): void {
  if (didLogRealtimeConfig) return;
  didLogRealtimeConfig = true;
  const raw = import.meta.env.VITE_SUPABASE_ENABLE_REALTIME;
  if (isSupabaseRealtimeEnabled()) {
    console.info(
      "[Supabase] Realtime WebSocket habilitado (omita a variável ou não use o valor \"false\"). Postgres e Auth via HTTP não são afetados.",
    );
    return;
  }
  console.info(
    `[Supabase] Realtime WebSocket desligado (VITE_SUPABASE_ENABLE_REALTIME=false). Valor lido: ${JSON.stringify(raw)}. Usando apenas REST/RPC — sem canais postgres_changes.`,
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
