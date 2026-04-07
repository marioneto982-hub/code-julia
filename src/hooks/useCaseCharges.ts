import { FunctionsFetchError } from "@supabase/functions-js";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { CASE_CHARGE_OPEN_PIPELINE_STATUSES } from "@/lib/case-charges-state";
import { translateFunctionsInvokeFailure } from "@/lib/supabase-functions-errors";

export type CaseChargeType = "entry" | "installment" | "single";
export type CaseChargeStatus =
  | "draft"
  | "generated"
  | "pending"
  | "paid"
  | "overdue"
  | "cancelled"
  | "refunded";

export interface CaseChargeRow {
  id: string;
  tenant_id: string;
  case_id: string;
  debtor_id: string;
  agreement_id: string | null;
  installment_group_id: string | null;
  charge_type: string;
  installment_number: number | null;
  description: string;
  amount: number;
  due_date: string;
  status: string;
  provider: string | null;
  provider_charge_id: string | null;
  invoice_url: string | null;
  pix_payload: string | null;
  pix_qr_code: string | null;
  paid_at: string | null;
  cancelled_at: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  debtors?: { name: string; document_number: string } | null;
  collection_cases?: { stage: string | null } | null;
}

export interface CaseChargeFilters {
  debtorId: string;
  caseId: string;
  status: string;
  dueFrom: string;
  dueTo: string;
  /** due_date asc (padrão operacional) ou created_at desc (histórico recente) */
  orderMode: "due_asc" | "created_desc";
  page: number;
  pageSize: number;
}

export interface CaseChargesListResult {
  rows: CaseChargeRow[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * Regra de fuso para cobranças:
 * - due_date: tipo `date` no PG — sem horário; comparação sempre por string/calendário YYYY-MM-DD.
 * - "Hoje" operacional = calendário America/Sao_Paulo (BRT, sem DST hoje).
 * - Vence hoje: due_date = spCalendarDateISO().
 * - Vence em 7 dias: due_date > hoje_sp E due_date <= hoje_sp + 7 dias (aritmética civil Y-M-D; sem Date no TZ local).
 * - Em atraso (métrica de calendário): due_date < hoje_sp e status na fila operacional
 *   (CASE_CHARGE_OPEN_PIPELINE_STATUSES). Não exige status persistido `overdue`.
 * - Pagas hoje: paid_at é timestamptz; janela [início do dia BRT, fim do dia BRT) via spTodayPaidAtBounds.
 */
export function spCalendarDateISO(d = new Date()): string {
  return d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

function isLeapYear(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function daysInMonth(y: number, m: number): number {
  switch (m) {
    case 1:
    case 3:
    case 5:
    case 7:
    case 8:
    case 10:
    case 12:
      return 31;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    case 2:
      return isLeapYear(y) ? 29 : 28;
    default:
      return 31;
  }
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Soma/subtrai dias no calendário civil gregoriano (apenas componentes Y-M-D; não usa o TZ local do navegador). */
export function addCalendarDaysYmd(ymd: string, days: number): string {
  const parts = ymd.split("-").map(Number);
  let y = parts[0];
  let m = parts[1];
  let d = parts[2];
  if (![y, m, d].every((n) => Number.isInteger(n) && n > 0)) return ymd;
  if (!Number.isFinite(days) || days === 0) return `${y}-${pad2(m)}-${pad2(d)}`;
  let delta = days;
  while (delta > 0) {
    const dim = daysInMonth(y, m);
    const room = dim - d;
    if (delta <= room) {
      d += delta;
      delta = 0;
    } else {
      delta -= room + 1;
      d = 1;
      if (m === 12) {
        m = 1;
        y++;
      } else {
        m++;
      }
    }
  }
  while (delta < 0) {
    if (d + delta >= 1) {
      d += delta;
      delta = 0;
    } else {
      delta += d;
      if (m === 1) {
        m = 12;
        y--;
      } else {
        m--;
      }
      d = daysInMonth(y, m);
    }
  }
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

/**
 * Soma meses no calendário civil; se o dia não existir no mês destino, usa o último dia do mês
 * (ex.: 31/01 + 1 mês → 28/02 ou 29/02). Independente do TZ local do navegador.
 */
function addCalendarMonthsYmd(ymd: string, months: number): string {
  const parts = ymd.split("-").map(Number);
  const y = parts[0];
  const mo = parts[1];
  const d = parts[2];
  if (![y, mo, d].every((n) => Number.isInteger(n) && n > 0)) return ymd;
  if (!Number.isFinite(months) || months === 0) return `${y}-${pad2(mo)}-${pad2(d)}`;
  const idx = y * 12 + (mo - 1) + months;
  const ty = Math.floor(idx / 12);
  const tm = idx - ty * 12 + 1;
  const dim = daysInMonth(ty, tm);
  const td = Math.min(d, dim);
  return `${ty}-${pad2(tm)}-${pad2(td)}`;
}

/** Janela do dia calendário BRT em intervalo UTC (timestamptz) para paid_at. */
export function spTodayPaidAtBounds(ymd = spCalendarDateISO()): { startIso: string; endIso: string } {
  const [y, m, d] = ymd.split("-").map(Number);
  const start = new Date(
    `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T00:00:00-03:00`,
  );
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

/** `due_date` (civil) já passou em relação a “hoje” operacional (São Paulo). Métrica/UX, não coluna `status`. */
export function isCaseChargeCalendarPastDue(dueDateYmd: string, todayYmd = spCalendarDateISO()): boolean {
  return dueDateYmd < todayYmd;
}

/**
 * Próxima ação: sempre derivada no front — não persistir.
 * dueDateYmd = due_date da linha (YYYY-MM-DD).
 * Complementa status persistido com leitura de calendário (MVP sem status `overdue` gravado pela UI).
 */
export function chargeNextAction(status: string, dueDateYmd: string): string {
  const today = spCalendarDateISO();
  const past = isCaseChargeCalendarPastDue(dueDateYmd, today);
  const isToday = dueDateYmd === today;
  switch (status) {
    case "draft":
      if (past) return "Emitir cobrança — atraso no calendário";
      if (isToday) return "Emitir cobrança — vence hoje";
      return "Emitir cobrança";
    case "generated":
      if (past) return "Enviar ao devedor — atraso no calendário";
      if (isToday) return "Enviar ao devedor — vence hoje";
      return "Enviar ao devedor";
    case "pending":
      if (dueDateYmd > today) return "Aguardar vencimento";
      if (past) return "Cobrar / reenviar";
      return "Acompanhar (vence hoje)";
    case "paid":
      return "Sem ação";
    case "overdue":
      return "Cobrar / reenviar (status no banco · etapa 2)";
    case "cancelled":
    case "refunded":
      return "Sem ação";
    default:
      return "—";
  }
}

export function chargeTypeLabel(t: string): string {
  switch (t) {
    case "entry":
      return "Entrada";
    case "installment":
      return "Parcela";
    case "single":
      return "Única";
    default:
      return t;
  }
}

export function chargeStatusLabel(s: string): string {
  const map: Record<string, string> = {
    draft: "Rascunho",
    generated: "Gerada",
    pending: "Pendente",
    paid: "Paga",
    overdue: "Vencida (status)",
    cancelled: "Cancelada",
    refunded: "Estornada",
  };
  return map[s] ?? s;
}

function applyCaseChargeFilters(q: any, filters: CaseChargeFilters): any {
  let x = q;
  if (filters.debtorId) x = x.eq("debtor_id", filters.debtorId);
  if (filters.caseId) x = x.eq("case_id", filters.caseId);
  if (filters.status) x = x.eq("status", filters.status);
  if (filters.dueFrom) x = x.gte("due_date", filters.dueFrom);
  if (filters.dueTo) x = x.lte("due_date", filters.dueTo);
  return x;
}

export function useCaseChargeSummary() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id;

  return useQuery({
    queryKey: ["case-charges-summary", tenantId, spCalendarDateISO()],
    enabled: !!tenantId,
    staleTime: 60_000,
    queryFn: async () => {
      const today = spCalendarDateISO();
      const day7 = addCalendarDaysYmd(today, 7);
      const { startIso, endIso } = spTodayPaidAtBounds(today);

      const sb = supabase as any;
      const dueTodayQ = sb
        .from("case_charges")
        .select("id", { count: "exact", head: true })
        .eq("due_date", today)
        .in("status", [...CASE_CHARGE_OPEN_PIPELINE_STATUSES]);

      const due7Q = sb
        .from("case_charges")
        .select("id", { count: "exact", head: true })
        .gt("due_date", today)
        .lte("due_date", day7)
        .in("status", ["draft", "generated", "pending"]);

      const calendarOverdueQ = sb
        .from("case_charges")
        .select("id", { count: "exact", head: true })
        .lt("due_date", today)
        .in("status", [...CASE_CHARGE_OPEN_PIPELINE_STATUSES]);

      const paidTodayQ = sb
        .from("case_charges")
        .select("id", { count: "exact", head: true })
        .eq("status", "paid")
        .gte("paid_at", startIso)
        .lt("paid_at", endIso);

      const [dueToday, due7, calendarOverdue, paidToday] = await Promise.all([
        dueTodayQ,
        due7Q,
        calendarOverdueQ,
        paidTodayQ,
      ]);

      if (dueToday.error) throw dueToday.error;
      if (due7.error) throw due7.error;
      if (calendarOverdue.error) throw calendarOverdue.error;
      if (paidToday.error) throw paidToday.error;

      return {
        dueToday: dueToday.count ?? 0,
        dueNext7Days: due7.count ?? 0,
        overdue: calendarOverdue.count ?? 0,
        paidToday: paidToday.count ?? 0,
      };
    },
  });
}

/** Emissão real Asaas (etapa 2.1): draft → pending. Idempotente se já pendente com provider_charge_id. */
export function useEmitCaseCharge() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: ["emit-case-charge"],
    mutationFn: async (caseChargeId: string) => {
      // Bearer da sessão: obrigatório para getCallerContext na Edge (não usar anon key como usuário).
      const { data: sessionWrap } = await supabase.auth.getSession();
      const accessToken = sessionWrap.session?.access_token;
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const { data, error } = await supabase.functions.invoke("emit-case-charge", {
        body: { case_charge_id: caseChargeId },
        headers,
      });

      type EmitPayload = {
        ok?: boolean;
        error?: string;
        code?: number;
        success?: boolean;
        case_charge?: CaseChargeRow;
        idempotent?: boolean;
      } | null;
      const body = data as EmitPayload;

      if (error) {
        if (error instanceof FunctionsFetchError) throw translateFunctionsInvokeFailure(error);
        throw new Error(body?.error ?? error.message);
      }

      if (body?.ok === false) {
        throw new Error(body.error ?? "Erro na emissão");
      }
      if (body?.error && body.success !== true) {
        throw new Error(body.error);
      }
      if (body?.success !== true || !body?.case_charge) {
        throw new Error(body?.error ?? "Resposta inválida da emissão");
      }
      return body;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["case-charges-list"] });
      void queryClient.invalidateQueries({ queryKey: ["case-charges-summary"] });
    },
  });
}

export function useCaseChargesList(filters: CaseChargeFilters) {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id;
  const page = Math.max(0, filters.page);
  const pageSize = Math.min(100, Math.max(1, filters.pageSize));

  return useQuery({
    queryKey: ["case-charges-list", tenantId, filters],
    enabled: !!tenantId,
    staleTime: 30_000,
    queryFn: async (): Promise<CaseChargesListResult> => {
      const from = page * pageSize;
      const to = from + pageSize - 1;

      let q = (supabase as any).from("case_charges").select(
        `
          *,
          debtors ( name, document_number ),
          collection_cases ( stage )
        `,
        { count: "exact" },
      );

      q = applyCaseChargeFilters(q, { ...filters, page, pageSize });

      if (filters.orderMode === "created_desc") {
        q = q.order("created_at", { ascending: false }).order("id", { ascending: false });
      } else {
        q = q.order("due_date", { ascending: true }).order("id", { ascending: true });
      }

      const { data, error, count } = await q.range(from, to);
      if (error) throw error;

      return {
        rows: (data || []) as CaseChargeRow[],
        total: count ?? 0,
        page,
        pageSize,
      };
    },
  });
}

export type ParseMoneyResult =
  | { ok: true; cents: number }
  | { ok: false; message: string };

/**
 * Interpreta entrada monetária (pt-BR comum: vírgula decimal, ponto milhar).
 * Retorna valor em centavos (inteiro) ou mensagem para o operador.
 */
export function parseMoneyStringToCents(raw: string): ParseMoneyResult {
  const s = raw.trim();
  if (!s) {
    return { ok: false, message: "Informe um valor monetário (ex.: 750 ou 750,00)." };
  }
  const noSpace = s.replace(/\s/g, "");
  if (!/^[\d.,]+$/.test(noSpace)) {
    return { ok: false, message: "Use apenas números e separadores (vírgula ou ponto), ex.: 100,00." };
  }
  const hasComma = noSpace.includes(",");
  const hasDot = noSpace.includes(".");
  let normalized: string;
  if (hasComma && hasDot) {
    if (noSpace.lastIndexOf(",") > noSpace.lastIndexOf(".")) {
      normalized = noSpace.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = noSpace.replace(/,/g, "");
    }
  } else if (hasComma) {
    normalized = noSpace.replace(",", ".");
  } else {
    normalized = noSpace;
  }
  const n = Number(normalized);
  if (!Number.isFinite(n)) {
    return { ok: false, message: "Valor inválido — não foi possível interpretar o montante." };
  }
  if (n <= 0) {
    return { ok: false, message: "O valor deve ser maior que zero." };
  }
  const cents = Math.round(n * 100);
  if (!Number.isInteger(cents) || cents <= 0 || cents > Number.MAX_SAFE_INTEGER) {
    return { ok: false, message: "Valor inválido — não foi possível interpretar o montante." };
  }
  return { ok: true, cents };
}

/**
 * Divide total em centavos em `count` parcelas; as primeiras `remainder` parcelas recebem +1 centavo.
 * A soma das parcelas em centavos é exatamente `totalCents`.
 */
export function splitTotalCentsAcrossInstallments(totalCents: number, count: number): number[] {
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    throw new Error("Total em centavos inválido");
  }
  if (!Number.isInteger(count) || count < 2) {
    throw new Error("Quantidade de parcelas inválida");
  }
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  return Array.from({ length: count }, (_, i) => base + (i < remainder ? 1 : 0));
}

/** Converte centavos inteiros em número com até 2 casas (para persistir em `amount`). */
export function centsToAmountNumber(cents: number): number {
  return Math.round(cents) / 100;
}

export function addMonthsToYmd(ymd: string, months: number): string {
  return addCalendarMonthsYmd(ymd, months);
}
