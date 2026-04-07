/** Linhas por POST à edge api-import-cases (máx. 500 no servidor). */
export const IMPORT_UPLOAD_BATCH_SIZE = 500;

/**
 * Últimas N linhas do envio: 1 linha por POST (evita falhas de lote no final).
 */
export const IMPORT_TAIL_SINGLE_ROW_THRESHOLD = 500;

/** Tamanho do próximo chunk: lotes cheios até a cauda; na cauda, 1 a 1. */
export function importChunkSizeForOffset(total: number, offset: number): number {
  const remaining = total - offset;
  if (remaining <= 0) return 0;
  if (remaining <= IMPORT_TAIL_SINGLE_ROW_THRESHOLD) return 1;
  return Math.min(IMPORT_UPLOAD_BATCH_SIZE, remaining);
}
