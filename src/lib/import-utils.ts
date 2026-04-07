import { parseImportDueDate } from '@/lib/import-due-date';

export interface ImportField {
  id: string;
  label: string;
  required: boolean;
  aliases: string[];
}

export interface RowError {
  field: string;
  code: string;
  message: string;
}

export interface ValidatedRow {
  rowNumber: number;
  rawData: Record<string, string>;
  mappedData: Record<string, any>;
  validationStatus: 'valid' | 'alert' | 'invalid';
  duplicationStatus: 'new' | 'exact_duplicate' | 'possible_duplicate' | 'conflict';
  qualityScore: number;
  qualityFlag: 'high' | 'medium' | 'low';
  errors: RowError[];
}

export const IMPORT_FIELDS: ImportField[] = [
  { id: 'name',             label: 'Nome',           required: true,  aliases: ['nome', 'nome completo', 'razão social', 'razao social', 'cliente', 'devedor'] },
  { id: 'cpf_cnpj',        label: 'CPF/CNPJ',       required: true,  aliases: ['cpf', 'cnpj', 'cpf/cnpj', 'documento', 'cpf_cnpj', 'doc'] },
  { id: 'original_value',  label: 'Valor Original',  required: true,  aliases: ['valor', 'valor original', 'valor da divida', 'valor divida', 'montante', 'vlr original', 'vlr', 'valor parcela', 'valor da parcela'] },
  { id: 'phone_primary',   label: 'Telefone',        required: false, aliases: ['telefone', 'tel', 'celular', 'fone', 'telefone principal', 'tel1', 'tel. principal', 'tel principal'] },
  { id: 'phone_secondary', label: 'Telefone 2',      required: false, aliases: ['telefone 2', 'tel2', 'telefone secundario', 'tel secundario', 'tel. secundario'] },
  { id: 'email',           label: 'E-mail',          required: false, aliases: ['email', 'e-mail', 'correio'] },
  { id: 'address',         label: 'Endereço',        required: false, aliases: ['endereco', 'endereço', 'rua', 'logradouro'] },
  { id: 'city',            label: 'Cidade',          required: false, aliases: ['cidade', 'municipio'] },
  { id: 'state',           label: 'Estado',          required: false, aliases: ['estado', 'uf'] },
  { id: 'zip_code',        label: 'CEP',             required: false, aliases: ['cep', 'codigo postal'] },
  { id: 'current_balance', label: 'Saldo Atual',     required: false, aliases: ['saldo', 'saldo atual', 'saldo devedor', 'vlr atualizado', 'saldo atualizado'] },
  { id: 'due_date',        label: 'Vencimento',      required: false, aliases: ['vencimento', 'data vencimento', 'dt vencimento', 'data de vencimento'] },
  { id: 'debt_date',       label: 'Data Dívida',     required: false, aliases: ['data da divida', 'data divida', 'dt debito', 'data debito'] },
  { id: 'contract_number', label: 'Nº Contrato',     required: false, aliases: ['contrato', 'numero contrato', 'no contrato', 'nº contrato', 'num contrato', 'n contrato'] },
  { id: 'installment_number', label: 'Nº Parcela',   required: false, aliases: ['no parcela', 'num parcela', 'numero parcela', 'n parcela', 'parcela'] },
  { id: 'debt_origin',     label: 'Origem / Produto',required: false, aliases: ['origem', 'produto', 'credor', 'origem da divida'] },
  { id: 'notes',           label: 'Observações',     required: false, aliases: ['observacoes', 'observações', 'obs', 'notas', 'dias atraso', 'dias em atraso'] },
  { id: 'internal_owner',  label: 'Responsável',     required: false, aliases: ['responsavel', 'operador', 'cobrador'] },
  { id: 'priority',        label: 'Prioridade',      required: false, aliases: ['prioridade', 'urgencia'] },
  { id: 'tags',            label: 'Tags',            required: false, aliases: ['tags', 'etiquetas', 'marcadores'] },
];

const VALID_UFS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'];

export function validateCPF(cpf: string): boolean {
  cpf = cpf.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(cpf[i]) * (10 - i);
  let d1 = 11 - (sum % 11);
  if (d1 >= 10) d1 = 0;
  if (parseInt(cpf[9]) !== d1) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(cpf[i]) * (11 - i);
  let d2 = 11 - (sum % 11);
  if (d2 >= 10) d2 = 0;
  return parseInt(cpf[10]) === d2;
}

export function validateCNPJ(cnpj: string): boolean {
  cnpj = cnpj.replace(/\D/g, '');
  if (cnpj.length !== 14 || /^(\d)\1+$/.test(cnpj)) return false;
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += parseInt(cnpj[i]) * w1[i];
  const d1 = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  if (parseInt(cnpj[12]) !== d1) return false;
  sum = 0;
  for (let i = 0; i < 13; i++) sum += parseInt(cnpj[i]) * w2[i];
  const d2 = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  return parseInt(cnpj[13]) === d2;
}

export function validateDocument(doc: string): { valid: boolean; type: 'cpf' | 'cnpj' | null; cleaned: string } {
  const cleaned = doc.replace(/\D/g, '');
  if (cleaned.length === 11) return { valid: validateCPF(cleaned), type: 'cpf', cleaned };
  if (cleaned.length === 14) return { valid: validateCNPJ(cleaned), type: 'cnpj', cleaned };
  return { valid: false, type: null, cleaned };
}

export function normalizePhone(phone: string): { normalized: string; valid: boolean } {
  if (!phone) return { normalized: '', valid: false };
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('55') && digits.length >= 12) { /* already has country code */ }
  else if (digits.length === 10 || digits.length === 11) digits = '55' + digits;
  else return { normalized: digits, valid: false };
  const valid = digits.length >= 12 && digits.length <= 13;
  return { normalized: valid ? '+' + digits : digits, valid };
}

export function validateEmail(email: string): boolean {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function parseDate(dateStr: string): string | null {
  if (!dateStr) return null;
  const str = String(dateStr).trim();
  // ISO datetime or date: "2025-12-16T00:00:00.000Z" or "2025-12-16"
  // No $ anchor — time component after the date is ignored
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const date = new Date(`${isoMatch[1]}-${isoMatch[2].padStart(2,'0')}-${isoMatch[3].padStart(2,'0')}`);
    if (!isNaN(date.getTime())) return date.toISOString().split('T')[0];
  }
  // DD/MM/YYYY with optional time component: "16/12/2025" or "16/12/2025 00:00:00"
  // No $ anchor — time component after the date is ignored
  const brMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (brMatch) {
    const [, d, m, y] = brMatch;
    const date = new Date(parseInt(y), parseInt(m) - 1, parseInt(d));
    if (!isNaN(date.getTime())) return date.toISOString().split('T')[0];
  }
  // Serial Excel (número ou string); mesmo critério que parseImportDueDate na edge
  const num = parseFloat(str.replace(",", "."));
  if (!isNaN(num) && num > 1 && num < 100000) {
    const ms = (num - 25569) * 86400 * 1000;
    const ud = new Date(ms);
    if (!isNaN(ud.getTime())) {
      const yy = ud.getUTCFullYear();
      const mo = ud.getUTCMonth() + 1;
      const da = ud.getUTCDate();
      if (yy >= 1900 && yy <= 2100) {
        return `${yy}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`;
      }
    }
  }
  return null;
}

export function parseMoneyValue(value: string): number | null {
  if (!value && value !== '0') return null;
  let str = String(value).trim();
  str = str.replace(/^R\$\s*/, '').replace(/\s/g, '');
  if (str.includes(',') && str.includes('.')) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }
  const num = parseFloat(str);
  return isNaN(num) ? null : Math.round(num * 100) / 100;
}

export function validateCEP(cep: string): boolean {
  return /^\d{8}$/.test(cep.replace(/\D/g, ''));
}

export function validateUF(uf: string): boolean {
  return VALID_UFS.includes(uf.toUpperCase().trim());
}

/**
 * Normalise a spreadsheet header for comparison:
 * lowercase → remove diacritics → strip asterisks → collapse whitespace.
 * "Valor Parcela *" → "valor parcela"
 * "Tel. Principal *" → "tel. principal"
 */
export function normalizeHeaderText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip diacritics
    .replace(/[º]/g, 'o')            // ordinal indicators
    .replace(/[ª]/g, 'a')
    .replace(/\*/g, '')               // strip asterisks
    .trim()
    .replace(/\s+/g, ' ');           // collapse internal spaces
}

export function autoMapColumns(headers: string[]): Record<number, string> {
  const mapping: Record<number, string> = {};
  const usedFields = new Set<string>();

  headers.forEach((header, idx) => {
    const normalized = normalizeHeaderText(header);
    for (const field of IMPORT_FIELDS) {
      if (usedFields.has(field.id)) continue;
      for (const alias of field.aliases) {
        const normalizedAlias = normalizeHeaderText(alias);
        if (normalized === normalizedAlias || normalized.includes(normalizedAlias) || normalizedAlias.includes(normalized)) {
          mapping[idx] = field.id;
          usedFields.add(field.id);
          break;
        }
      }
      if (mapping[idx]) break;
    }
  });

  return mapping;
}

/**
 * Find the first row that looks like a real header row.
 *
 * Strategy (two passes):
 *  1. Strong signal: a cell that is EXACTLY "cpf", "cnpj" or "cpf/cnpj".
 *     Merged group-header rows (e.g. "DADOS DO DEVEDOR", "CONTATO") never
 *     have a cell with that literal value, so this pass is false-positive-free.
 *  2. Weak fallback: require ≥ 2 cells that start with a known signal word.
 *     A single match could be a section title like "NOME DO DEVEDOR" or
 *     "VALORES" — demanding two matches avoids those false positives.
 *
 * Returns the row index (0-based). Returns 0 if nothing is detected.
 */
export function detectHeaderRow(rows: string[][]): number {
  const STRONG = ['cpf', 'cnpj', 'cpf/cnpj'];
  const WEAK   = ['nome', 'name', 'valor', 'vencimento', 'telefone', 'tel.', 'endereco'];

  // Pass 1 — strong signal (exact CPF/CNPJ cell)
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const cells = rows[i].map(c => normalizeHeaderText(String(c)));
    if (cells.some(c => STRONG.includes(c))) return i;
  }

  // Pass 2 — weak fallback (≥ 2 known column-name signals in the same row)
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const cells = rows[i].map(c => normalizeHeaderText(String(c)));
    const matches = cells.filter(c => WEAK.some(s => c === s || c.startsWith(s))).length;
    if (matches >= 2) return i;
  }

  return 0;
}

export function mapRow(row: string[], _headers: string[], mapping: Record<number, string>): Record<string, string> {
  const mapped: Record<string, string> = {};
  Object.entries(mapping).forEach(([colIdx, fieldId]) => {
    const val = row[parseInt(colIdx)];
    if (val !== undefined && val !== null) mapped[fieldId] = String(val).trim();
  });
  return mapped;
}

/** Campos cuja falha impede importação coerente; vencimento futuro/válido não entra aqui (juros no motor do sistema). */
const BLOCKING_IMPORT_FIELDS = ['name', 'cpf_cnpj', 'original_value'] as const;

export function validateRow(
  mapped: Record<string, string>,
  rowNumber?: number,
): { status: 'valid' | 'alert' | 'invalid'; errors: RowError[]; score: number } {
  const errors: RowError[] = [];
  let deductions = 0;

  if (!mapped.name?.trim()) {
    errors.push({ field: 'name', code: 'REQUIRED', message: 'Nome é obrigatório' });
    deductions += 25;
  }

  if (!mapped.cpf_cnpj?.trim()) {
    errors.push({ field: 'cpf_cnpj', code: 'REQUIRED', message: 'CPF/CNPJ é obrigatório' });
    deductions += 25;
  } else {
    const docResult = validateDocument(mapped.cpf_cnpj);
    if (!docResult.valid) {
      errors.push({ field: 'cpf_cnpj', code: 'INVALID_FORMAT', message: 'CPF/CNPJ inválido' });
      deductions += 20;
    }
  }

  if (!mapped.original_value?.trim()) {
    errors.push({ field: 'original_value', code: 'REQUIRED', message: 'Valor original é obrigatório' });
    deductions += 20;
  } else {
    const val = parseMoneyValue(mapped.original_value);
    if (val === null || val <= 0) {
      errors.push({ field: 'original_value', code: 'INVALID_VALUE', message: 'Valor original inválido' });
      deductions += 15;
    }
  }

  if (mapped.email && !validateEmail(mapped.email)) {
    errors.push({ field: 'email', code: 'INVALID_FORMAT', message: 'E-mail inválido' });
    deductions += 5;
  }
  if (mapped.phone_primary && !normalizePhone(mapped.phone_primary).valid) {
    errors.push({ field: 'phone_primary', code: 'INVALID_FORMAT', message: 'Telefone inválido' });
    deductions += 5;
  }
  if (mapped.due_date?.trim()) {
    const due = parseImportDueDate(mapped.due_date, rowNumber);
    if (!due.ok) {
      errors.push({ field: 'due_date', code: 'INVALID_DATE', message: (due as any).message });
      deductions += 5;
    }
  }
  if (mapped.zip_code && !validateCEP(mapped.zip_code)) {
    errors.push({ field: 'zip_code', code: 'INVALID_FORMAT', message: 'CEP inválido' });
    deductions += 3;
  }
  if (mapped.state && !validateUF(mapped.state)) {
    errors.push({ field: 'state', code: 'INVALID_UF', message: 'UF inválida' });
    deductions += 3;
  }

  const optionalFields = ['phone_primary', 'email', 'address', 'city', 'state', 'zip_code', 'due_date', 'contract_number'];
  const filled = optionalFields.filter(f => mapped[f]?.trim()).length;
  const bonus = Math.round((filled / optionalFields.length) * 10);

  const score = Math.min(100, Math.max(0, 100 - deductions + bonus));

  const hasBlockingError = errors.some((e) => {
    if (e.code === 'REQUIRED') return BLOCKING_IMPORT_FIELDS.includes(e.field as typeof BLOCKING_IMPORT_FIELDS[number]);
    if (e.code === 'INVALID_FORMAT' || e.code === 'INVALID_VALUE') {
      return BLOCKING_IMPORT_FIELDS.includes(e.field as typeof BLOCKING_IMPORT_FIELDS[number]);
    }
    return false;
  });
  const status = hasBlockingError ? 'invalid' : errors.length > 0 ? 'alert' : 'valid';

  return { status, errors, score };
}

export function detectDuplicatesInFile(rows: ValidatedRow[]): void {
  const cpfMap = new Map<string, number[]>();
  rows.forEach((row) => {
    if (row.validationStatus === 'invalid') return;
    const doc = row.mappedData.cpf_cnpj?.replace(/\D/g, '');
    if (doc) {
      const existing = cpfMap.get(doc) || [];
      existing.push(row.rowNumber);
      cpfMap.set(doc, existing);
    }
  });
  cpfMap.forEach((rowNumbers) => {
    if (rowNumbers.length > 1) {
      rowNumbers.slice(1).forEach(rn => {
        const row = rows.find(r => r.rowNumber === rn);
        if (row) row.duplicationStatus = 'exact_duplicate';
      });
    }
  });
}

export function getQualityFlag(score: number): 'high' | 'medium' | 'low' {
  if (score >= 80) return 'high';
  if (score >= 60) return 'medium';
  return 'low';
}
