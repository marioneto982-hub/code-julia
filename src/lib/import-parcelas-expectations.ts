/**
 * Espelha a lógica de filtro/validação de supabase/functions/api-import-cases (parcelas).
 * Usado para reconciliação no cliente: mesmas regras → mesmos totais que o servidor.
 */
import { parseImportDueDate } from "@/lib/import-due-date";

const COLUMN_MAP: [RegExp, string][] = [
  [/^nome\s*completo\s*\*?\s*$|^nome\s*\*?\s*$/i, "name"],
  [/^cpf\s*\*?\s*$|^cpf\/cnpj\s*\*?\s*$/i, "document_number"],
  [/^tel\.?\s*principal\s*\*?\s*$|^telefone\s*principal\s*\*?\s*$/i, "phone_primary"],
  [/^tel\.?\s*secund[aá]rio\s*\*?\s*$|^telefone\s*secund[aá]rio\s*\*?\s*$/i, "phone_secondary"],
  [/^endere[cç]o\s*\*?\s*$/i, "address"],
  [/^e-mail\s*\*?\s*$|^email\s*\*?\s*$/i, "email"],
  [
    /^valor\s*parcela\s*\*?\s*$|^valor\s*original\s*\*?\s*$|^valor\s*da\s*parcela\s*\*?\s*$/i,
    "valor_parcela",
  ],
  [/^vencimento\b/i, "due_date"],
  [/^data\s+vencimento\b/i, "due_date"],
  [/^n[oº]\.?\s*parcela\s*\*?\s*$|^num\.?\s*parcela\s*\*?\s*$/i, "installment_number"],
  [/^n[oº]\.?\s*contrato\s*\*?\s*$/i, "contract_number"],
  [/^produto\s*\*?\s*$/i, "product"],
  [/^saldo\s*atualizado\s*\*?\s*$/i, "updated_balance"],
  [/^observa[cç][oõ]es\s*\*?\s*$/i, "notes"],
  [/^dias\s*atraso\s*\*?\s*$|^dias\s*em\s*atraso\s*\*?\s*$/i, "days_overdue"],
];

const INSTRUCTION_PATTERN = /como usar|recuperacrm|passo[\s\d]/i;
const TOTAL_PLANILHA_PATTERN =
  /total\s*(da\s*)?planilha|total\s*geral|^total\s*$/i;

/** Cabeçalhos típicos da planilha de parcelas (Iturama / api-import-cases). */
const PARCELAS_HEADER_SIGNALS = [
  "valor parcela",
  "valor original",
  "valor da parcela",
  "vencimento",
  "no parcela",
  "nº parcela",
  "num parcela",
];

/** Mesmo critério de ImportParcelasPage / detecção no edge function. */
export function looksLikeParcelasHeaders(headers: string[]): boolean {
  const lower = headers.map((h) => h.toLowerCase().replace(/\*/g, "").trim());
  return PARCELAS_HEADER_SIGNALS.some((sig) => lower.some((h) => h.includes(sig)));
}

export const MIN_VALOR_CENTS_PARCELA = 1n;
export const MAX_VALOR_CENTS_PARCELA = 9_999_999_99n;

function normaliseHeader(raw: string): string | null {
  const trimmed = raw.trim();
  for (const [pattern, field] of COLUMN_MAP) {
    if (pattern.test(trimmed)) return field;
  }
  return null;
}

function normaliseRow(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith("_")) continue;
    const canonical = normaliseHeader(k);
    if (canonical) out[canonical] = v?.trim() ?? "";
  }
  return out;
}

function cleanCpf(v: string): string {
  return (v || "").replace(/\D/g, "");
}

function isValidCpfCnpj(digits: string): boolean {
  if (digits.length !== 11 && digits.length !== 14) return false;
  if (!/^\d+$/.test(digits)) return false;
  if (/^(\d)\1+$/.test(digits)) return false;
  return true;
}

export function parseBRLToCents(v: string | undefined): bigint {
  if (!v) return 0n;
  const cleaned = v.replace(/[R$\s]/g, "").trim();
  if (!cleaned) return 0n;
  let neg = false;
  let s = cleaned;
  if (s.startsWith("-")) {
    neg = true;
    s = s.slice(1);
  }
  let intPart = "";
  let fracPart = "00";
  if (s.includes(",")) {
    const [a, b] = s.split(",", 2);
    intPart = a.replace(/\./g, "");
    fracPart = (b || "00").replace(/\D/g, "").padEnd(2, "0").slice(0, 2);
  } else if (s.includes(".")) {
    const lastDot = s.lastIndexOf(".");
    intPart = s.slice(0, lastDot).replace(/\./g, "");
    fracPart = s.slice(lastDot + 1).replace(/\D/g, "").padEnd(2, "0").slice(0, 2);
  } else {
    intPart = s.replace(/\D/g, "");
  }
  if (!intPart && !fracPart) return 0n;
  const cents =
    BigInt(intPart || "0") * 100n +
    BigInt(fracPart.padStart(2, "0").slice(0, 2));
  return neg ? -cents : cents;
}

export function centsToNumericString(cents: bigint): string {
  const neg = cents < 0n;
  const v = neg ? -cents : cents;
  const intPart = v / 100n;
  const frac = (v % 100n).toString().padStart(2, "0");
  return `${neg ? "-" : ""}${intPart}.${frac}`;
}

export function isTotalPlanilhaRow(row: Record<string, string>): boolean {
  const nome = (row.name || "").trim();
  if (TOTAL_PLANILHA_PATTERN.test(nome)) return true;
  const doc = cleanCpf(row.document_number || "");
  if (!doc && /total/i.test(nome)) return true;
  return false;
}

export type ParcelasReconciliation = {
  expected_debt_count: number;
  expected_distinct_debtors: number;
  expected_sum_original: string;
  expected_active_cases: number;
};

/**
 * Metas alinhadas ao processamento no servidor (linhas que gerarão 1 debt cada).
 */
export function computeParcelasReconciliation(
  dataRows: Record<string, string>[],
  headerRowIndex: number,
): ParcelasReconciliation {
  const cpfs = new Set<string>();
  let debtCount = 0;
  let sumCents = 0n;

  for (let i = 0; i < dataRows.length; i++) {
    const raw = dataRows[i];
    const rn = parseInt(String(raw._rowNumber ?? ""), 10);
    const sheetRow = Number.isFinite(rn) ? rn : headerRowIndex + i + 2;
    const row = normaliseRow(raw);
    if (isTotalPlanilhaRow(row)) continue;

    const cpf = cleanCpf(row.document_number || "");
    if (!isValidCpfCnpj(cpf)) continue;
    if (INSTRUCTION_PATTERN.test(row.name || "")) continue;

    const valorCents = parseBRLToCents(row.valor_parcela);
    if (
      valorCents < MIN_VALOR_CENTS_PARCELA ||
      valorCents > MAX_VALOR_CENTS_PARCELA
    ) {
      continue;
    }

    const due = parseImportDueDate(row.due_date, sheetRow);
    if (!due.ok) continue;

    debtCount += 1;
    sumCents += valorCents;
    cpfs.add(cpf);
  }

  const distinct = cpfs.size;
  return {
    expected_debt_count: debtCount,
    expected_distinct_debtors: distinct,
    expected_sum_original: centsToNumericString(sumCents),
    expected_active_cases: distinct,
  };
}

/** Anexa número da linha na planilha (1-based) para mensagens de erro no servidor. */
export function attachSheetRowNumbers(
  dataRows: Record<string, string>[],
  headerRowIndex: number,
): Record<string, string>[] {
  return dataRows.map((row, i) => ({
    ...row,
    _rowNumber: String(headerRowIndex + i + 2),
  }));
}
