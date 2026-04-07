/**
 * Parse e validação de vencimento para importação (wizard / parcelas / API).
 * Retorna ISO date YYYY-MM-DD sem deslocar dia em dd/mm/yyyy (montagem direta).
 */

export type ImportDueDateOk = { ok: true; iso: string };
export type ImportDueDateErr = { ok: false; message: string };
export type ImportDueDateResult = ImportDueDateOk | ImportDueDateErr;

function linePrefix(rowNumber: number | undefined): string {
  return rowNumber != null ? `Linha ${rowNumber}: ` : "";
}

/** Valores que devem ser tratados como vencimento ausente (não silenciosamente null). */
function isExplicitlyEmpty(value: string): boolean {
  const s = value.trim();
  if (!s) return true;
  if (s === "-" || s === "—" || s === "–") return true;
  if (/^n\/?a$/i.test(s)) return true;
  if (s.toLowerCase() === "null" || s.toLowerCase() === "undefined") return true;
  return false;
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const t = Date.UTC(y, m - 1, d);
  const dt = new Date(t);
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isoFrom(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Ano com 2 dígitos: típico em Excel BR (25 → 2025; 99 → 1999). */
function expandTwoDigitYear(yy: number): number {
  if (yy >= 100) return yy;
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

/**
 * @param value - célula da planilha, ISO, BR, serial Excel (número ou string)
 * @param rowNumber - para mensagem "Linha X: ..."
 */
export function parseImportDueDate(value: unknown, rowNumber?: number): ImportDueDateResult {
  const prefix = linePrefix(rowNumber);
  const absentMsg = `${prefix}vencimento da parcela ausente ou inválido`;
  const invalidMsg = `${prefix}vencimento da parcela ausente ou inválido`;

  if (value === null || value === undefined) {
    return { ok: false, message: absentMsg };
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return parseImportDueDate(String(value), rowNumber);
  }

  let str = String(value).trim();
  if (str.charCodeAt(0) === 0xfeff) str = str.slice(1);
  if (isExplicitlyEmpty(str)) {
    return { ok: false, message: absentMsg };
  }

  // yyyy-mm-dd ou yyyy/mm/dd (só data; ignora hora depois do match)
  const ymd = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (ymd) {
    const y = parseInt(ymd[1], 10);
    const m = parseInt(ymd[2], 10);
    const d = parseInt(ymd[3], 10);
    if (isValidYmd(y, m, d)) return { ok: true, iso: isoFrom(y, m, d) };
    return { ok: false, message: invalidMsg };
  }

  // dd/mm/yyyy | dd-mm-yyyy | dd.mm.yyyy — ano 4 dígitos; permite hora depois
  const dmy4 = str.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})(?:\D|$)/);
  if (dmy4) {
    const d = parseInt(dmy4[1], 10);
    const m = parseInt(dmy4[2], 10);
    const y = parseInt(dmy4[3], 10);
    if (isValidYmd(y, m, d)) return { ok: true, iso: isoFrom(y, m, d) };
    return { ok: false, message: invalidMsg };
  }

  // dd/mm/yy — comum em export Excel BR
  const dmy2 = str.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2})(?:\D|$)/);
  if (dmy2) {
    const d = parseInt(dmy2[1], 10);
    const m = parseInt(dmy2[2], 10);
    const y = expandTwoDigitYear(parseInt(dmy2[3], 10));
    if (isValidYmd(y, m, d)) return { ok: true, iso: isoFrom(y, m, d) };
    return { ok: false, message: invalidMsg };
  }

  // Serial Excel (planilha)
  const num = parseFloat(str.replace(",", "."));
  if (!isNaN(num) && num > 1 && num < 100000) {
    const ms = (num - 25569) * 86400 * 1000;
    const ud = new Date(ms);
    if (!isNaN(ud.getTime())) {
      const yy = ud.getUTCFullYear();
      const mo = ud.getUTCMonth() + 1;
      const da = ud.getUTCDate();
      if (yy >= 1900 && yy <= 2100) {
        return {
          ok: true,
          iso: isoFrom(yy, mo, da),
        };
      }
    }
  }

  return { ok: false, message: invalidMsg };
}
