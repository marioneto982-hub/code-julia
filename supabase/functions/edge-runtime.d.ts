/**
 * Tipos mínimos para o editor TypeScript (Cursor/VS Code) nos Edge Functions Deno.
 * Não altera runtime nem dados/planilhas — apenas silencia TS2304/TS2307 locais.
 */

declare namespace Deno {
  namespace env {
    function get(key: string): string | undefined;
  }
}

declare module "https://deno.land/std@0.168.0/http/server.ts" {
  export function serve(handler: (request: Request) => Response | Promise<Response>): void;
}

declare module "https://esm.sh/@supabase/supabase-js@2" {
  export * from "@supabase/supabase-js";
}
