import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type AIControlSupabaseClient = SupabaseClient<Database>;

function throwQueryError(operation: string, message: string): never {
  throw new Error(`${operation} falhou: ${message}`);
}

/**
 * Conta linhas em communication_logs com sent_at definido e no intervalo semiaberto
 * [dateFrom, dateTo): gte(dateFrom), lt(dateTo).
 */
export async function getSentMessagesCount(
  client: AIControlSupabaseClient,
  tenantId: string,
  dateFrom: string,
  dateTo: string,
): Promise<number> {
  const { count, error } = await client
    .from("communication_logs")
    .select("*", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .not("sent_at", "is", null)
    .gte("sent_at", dateFrom)
    .lt("sent_at", dateTo);

  if (error) {
    throwQueryError("getSentMessagesCount", error.message);
  }

  return count ?? 0;
}

/**
 * Conta interações do devedor — intervalo semiaberto [dateFrom, dateTo) em occurred_at.
 */
export async function getHumanRepliesCount(
  client: AIControlSupabaseClient,
  tenantId: string,
  dateFrom: string,
  dateTo: string,
): Promise<number> {
  const { count, error } = await client
    .from("case_interactions")
    .select("*", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .eq("emitter_type", "human")
    .gte("occurred_at", dateFrom)
    .lt("occurred_at", dateTo);

  if (error) {
    throwQueryError("getHumanRepliesCount", error.message);
  }

  return count ?? 0;
}

/**
 * Conta sessões de IA — intervalo semiaberto [dateFrom, dateTo) em started_at.
 */
export async function getSessionsCount(
  client: AIControlSupabaseClient,
  tenantId: string,
  dateFrom: string,
  dateTo: string,
): Promise<number> {
  const { count, error } = await client
    .from("ai_sessions")
    .select("*", { count: "exact", head: true })
    .eq("tenant_id", tenantId)
    .gte("started_at", dateFrom)
    .lt("started_at", dateTo);

  if (error) {
    throwQueryError("getSessionsCount", error.message);
  }

  return count ?? 0;
}
