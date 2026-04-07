import { FunctionsFetchError } from "@supabase/functions-js";

const EDGE_UNREACHABLE_HINT =
  "Não foi possível contatar a Edge Function. Isso costuma ser bloqueio local: no Chrome, DevTools (F12) → aba \"Rede\" → desative \"Bloqueio de solicitações de rede\" (Network request blocking) se houver URLs como *supabase*; desative temporariamente extensões (bloqueador de anúncios/privacidade) neste site. Se persistir, confira conexão e se a função está publicada no projeto Supabase.";

/** Mensagem mais acionável que o genérico do SDK quando o fetch nem chega a concluir (ex.: DevTools bloqueando a rede). */
export function translateFunctionsInvokeFailure(error: unknown): Error {
  if (error instanceof FunctionsFetchError) {
    return new Error(EDGE_UNREACHABLE_HINT);
  }
  if (error instanceof Error) return error;
  return new Error(String(error));
}
