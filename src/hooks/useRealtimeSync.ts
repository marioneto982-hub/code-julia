import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isSupabaseRealtimeEnabled } from "@/lib/supabase-realtime";

interface RealtimeSyncConfig {
  /** Tabelas a observar (ex: "collection_cases", "debts") */
  tables: string[];
  /** Query keys a invalidar quando houver mudança */
  queryKeys: string[][];
  /** Filtro opcional (ex: "portfolio_id=eq.xxx") */
  filter?: string;
  /** Canal único (evita duplicatas) */
  channelName: string;
  /** Desabilitar (ex: quando id é undefined) */
  enabled?: boolean;
}

/**
 * Hook reutilizável de Supabase Realtime.
 * Observa INSERT/UPDATE/DELETE em tabelas e invalida query keys automaticamente.
 * Fallback para polling de 30s quando Realtime está desabilitado.
 */
export function useRealtimeSync(config: RealtimeSyncConfig) {
  const qc = useQueryClient();
  const { tables, queryKeys, filter, channelName, enabled = true } = config;

  useEffect(() => {
    if (!enabled) return;

    const invalidateAll = () => {
      for (const key of queryKeys) {
        qc.invalidateQueries({ queryKey: key });
      }
    };

    const channel = supabase.channel(channelName);

    for (const table of tables) {
      const opts: Record<string, string> = {
        event: "*",
        schema: "public",
        table,
      };
      if (filter) opts.filter = filter;

      channel.on("postgres_changes" as any, opts, invalidateAll);
    }

    channel.subscribe();

    // Fallback polling quando Realtime está desabilitado
    const pollMs = isSupabaseRealtimeEnabled() ? 0 : 30_000;
    const pollId = pollMs > 0
      ? window.setInterval(invalidateAll, pollMs)
      : 0;

    return () => {
      supabase.removeChannel(channel);
      if (pollId) window.clearInterval(pollId);
    };
  }, [enabled, channelName, JSON.stringify(tables), JSON.stringify(queryKeys), filter, qc]);
}
