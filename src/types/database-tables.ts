import type { Database } from "@/integrations/supabase/types";

/** Estágio de caso (enum Postgres) — evita `as any` em filtros. */
export type CaseStage = Database["public"]["Enums"]["case_stage"];

export type TenantScopedRow = {
  tenant_id: string;
};
