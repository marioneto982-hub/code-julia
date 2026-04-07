import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";

export interface ExecutiveSummary {
  total_portfolio_value: number;
  total_recovered: number;
  active_cases: number;
  active_agreements: number;
  active_agreements_value: number;
  broken_agreements: number;
  completed_agreements: number;
  active_promises: number;
  active_promises_value: number;
  broken_promises: number;
  pending_approvals: number;
  today_contacts: number;
}

export interface FunnelItem {
  stage: string;
  case_count: number;
  total_value: number;
}

export interface AgingItem {
  bucket: string;
  case_count: number;
  total_value: number;
}

export interface WalletItem {
  id: string;
  name: string;
  active_cases: number;
  total_value: number;
  recovered_value: number;
}

export interface OperationalAlerts {
  promises_due_today: number;
  promises_overdue: number;
  boletos_due_today: number;
  boletos_overdue_recent: number;
  pending_approvals: number;
  urgent_approvals: number;
  pending_handoffs: number;
  overdue_tasks: number;
  cases_without_contact_7d: number;
}

export interface PromiseDueToday {
  id: string;
  case_id: string;
  promised_value: number;
  promised_date: string;
  status: string;
  debtor_name: string;
  case_number: string;
  is_overdue: boolean;
}

export interface BoletoDueToday {
  id: string;
  boleto_number: string;
  case_id: string;
  value: number;
  due_date: string;
  status: string;
  sent_via: string | null;
  alert_sent_due_day: boolean;
  debtor_name: string;
  case_number: string;
  is_overdue: boolean;
}

export interface RecentCase {
  id: string;
  debtor_id: string;
  debtor_name: string;
  debtor_document: string;
  total_debt: number;
  debt_count: number;
  stage: string;
  assigned_to: string | null;
  assigned_type: string | null;
  portfolio_id: string | null;
  contact_score: number;
  priority: string | null;
  next_action: string | null;
  next_action_date: string | null;
  last_contact_at: string | null;
  recovery_score: number | null;
}

type DebtRow = {
  debtor_id: string | null;
  portfolio_id: string | null;
  original_amount: number | null;
  total_amount: number | null;
  status: string | null;
  days_overdue: number | null;
  deleted_at?: string | null;
};

type BoletoRow = {
  case_id: string | null;
  paid_value?: number | null;
  value?: number | null;
  status: string | null;
  paid_at?: string | null;
  due_date?: string | null;
  overdue_days?: number | null;
  sent_via?: string | null;
  alert_sent_due_day?: boolean | null;
  boleto_number?: string | null;
};

type CollectionCaseRow = {
  id: string;
  debtor_id: string | null;
  portfolio_id: string | null;
  stage: string;
  total_debt: number | null;
  assigned_to: string | null;
  assigned_type: string | null;
  contact_score: number | null;
  priority: string | null;
  next_action: string | null;
  next_action_date: string | null;
  last_contact_at: string | null;
  recovery_score: number | null;
  created_at?: string | null;
  deleted_at?: string | null;
  debtors?: {
    name?: string | null;
    document_number?: string | null;
  } | null;
};

type AgreementRow = {
  status: string | null;
  total_value: number | null;
  created_at: string | null;
};

type PromiseRow = {
  id?: string;
  case_id?: string | null;
  status: string | null;
  promised_value: number | null;
  promised_date: string | null;
  created_at: string | null;
};

type ApprovalRow = {
  status: string | null;
  deadline_at?: string | null;
};

type ContactRow = {
  contacted_at: string | null;
};

type PortfolioRow = {
  id: string;
  name: string;
};

const CLOSED_CASE_STAGES = new Set([
  "encerrado",
  "encerrado_sem_recuperacao",
  "encerrado_com_recuperacao",
]);

const EXECUTIVE_REALTIME_TABLES = [
  "collection_cases",
  "debts",
  "boletos",
  "case_agreements",
  "case_promises",
  "approval_requests_v2",
  "case_contacts",
  "client_portfolios",
  "asaas_payments",
  "signed_agreements",
];

const OPERATIONAL_REALTIME_TABLES = [
  "collection_cases",
  "debts",
  "boletos",
  "case_promises",
  "approval_requests_v2",
  "case_tasks",
  "ai_handoff_summaries",
];

function isPaidDebtStatus(status: string | null) {
  return status === "paga" || status === "paid";
}

function isInactiveDebtStatus(status: string | null) {
  return isPaidDebtStatus(status) || status === "cancelada" || status === "prescrita";
}

function isPaidAgreementStatus(status: string | null) {
  return status === "completed" || status === "assinado";
}

function isActiveAgreementStatus(status: string | null) {
  return status === "active" || status === "enviado_assinatura" || status === "aguardando_revisao";
}

function asNumber(value: number | null | undefined) {
  return Number(value ?? 0);
}

function isActiveDebt(debt: Pick<DebtRow, "status" | "deleted_at">) {
  return !debt.deleted_at && !isInactiveDebtStatus(debt.status);
}

function isActiveCase(currentCase: Pick<CollectionCaseRow, "stage" | "deleted_at">) {
  return !currentCase.deleted_at && !CLOSED_CASE_STAGES.has(currentCase.stage);
}

type DebtAggregate = {
  debt_count: number;
  total_original_amount: number;
  total_amount: number;
};

function aggregateActiveDebtsByDebtor(
  debts: Array<Pick<DebtRow, "debtor_id" | "original_amount" | "total_amount" | "status" | "deleted_at">>
) {
  const aggregates = new Map<string, DebtAggregate>();

  for (const debt of debts) {
    if (!debt.debtor_id || !isActiveDebt(debt)) continue;

    const current = aggregates.get(debt.debtor_id) ?? {
      debt_count: 0,
      total_original_amount: 0,
      total_amount: 0,
    };

    current.debt_count += 1;
    current.total_original_amount += asNumber(debt.original_amount);
    current.total_amount += asNumber(debt.total_amount);
    aggregates.set(debt.debtor_id, current);
  }

  return aggregates;
}

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function getAgingBucket(daysOverdue: number) {
  if (daysOverdue <= 0) return "0";
  if (daysOverdue <= 30) return "1-30";
  if (daysOverdue <= 60) return "31-60";
  if (daysOverdue <= 90) return "61-90";
  if (daysOverdue <= 180) return "91-180";
  if (daysOverdue <= 360) return "181-360";
  return "360+";
}

async function expectData<T>(promise: PromiseLike<{ data: T | null; error: { message: string } | null }>, scope: string) {
  const { data, error } = await promise;
  if (error) {
    console.error(`[Dashboard][${scope}]`, error);
    throw new Error(error.message);
  }
  return data;
}

async function fetchExecutiveSummary(tenantId: string, dateFrom?: string, dateTo?: string): Promise<ExecutiveSummary> {
  const rangeStart = dateFrom ? new Date(dateFrom) : new Date(Date.now() - 30 * 86400000);
  const rangeEnd = dateTo ? new Date(dateTo) : new Date();

  const [debts, boletos, cases, agreements, promises, approvals, contacts] = await Promise.all([
    expectData(
      supabase.from("debts").select("debtor_id, original_amount, total_amount, status, deleted_at").eq("tenant_id", tenantId).is("deleted_at", null),
      "executive_summary:debts"
    ) as Promise<Pick<DebtRow, "debtor_id" | "original_amount" | "total_amount" | "status" | "deleted_at">[] | null>,
    expectData(
      supabase.from("boletos").select("paid_value, status, paid_at").eq("tenant_id", tenantId),
      "executive_summary:boletos"
    ) as Promise<Pick<BoletoRow, "paid_value" | "status" | "paid_at">[] | null>,
    expectData(
      supabase.from("collection_cases").select("debtor_id, stage, total_debt, deleted_at").eq("tenant_id", tenantId).is("deleted_at", null),
      "executive_summary:cases"
    ) as Promise<Pick<CollectionCaseRow, "debtor_id" | "stage" | "total_debt" | "deleted_at">[] | null>,
    expectData(
      supabase.from("case_agreements").select("status, total_value, created_at").eq("tenant_id", tenantId),
      "executive_summary:agreements"
    ) as Promise<AgreementRow[] | null>,
    expectData(
      supabase.from("case_promises").select("status, promised_value, created_at").eq("tenant_id", tenantId),
      "executive_summary:promises"
    ) as Promise<PromiseRow[] | null>,
    expectData(
      supabase.from("approval_requests_v2").select("status").eq("tenant_id", tenantId),
      "executive_summary:approvals"
    ) as Promise<ApprovalRow[] | null>,
    expectData(
      supabase.from("case_contacts").select("contacted_at").eq("tenant_id", tenantId),
      "executive_summary:contacts"
    ) as Promise<ContactRow[] | null>,
  ]);

  const activeDebtAggregates = aggregateActiveDebtsByDebtor(debts ?? []);

  // Primary source: sum total_debt from active collection_cases (always available).
  // Fallback to debts aggregate only if cases sum is zero (e.g. debts table exposed via PostgREST).
  const casesTotalDebt = (cases ?? [])
    .filter((c) => isActiveCase(c) && (c as any).total_debt > 0)
    .reduce((sum, c) => sum + Number((c as any).total_debt ?? 0), 0);

  const debtsAggregateTotal = Array.from(activeDebtAggregates.values())
    .reduce((sum, debt) => sum + debt.total_original_amount, 0);

  const totalPortfolioValue = casesTotalDebt > 0 ? casesTotalDebt : debtsAggregateTotal;

  const totalRecovered = (boletos ?? [])
    .filter((boleto) => boleto.status === "paid" && boleto.paid_at)
    .filter((boleto) => {
      const paidAt = new Date(boleto.paid_at!);
      return paidAt >= rangeStart && paidAt <= rangeEnd;
    })
    .reduce((sum, boleto) => sum + asNumber(boleto.paid_value), 0);

  const activeCases = (cases ?? [])
    .filter((item) => isActiveCase(item))
    .length;
  const activeAgreements = (agreements ?? []).filter((item) => isActiveAgreementStatus(item.status)).length;
  const activeAgreementsValue = (agreements ?? [])
    .filter((item) => isActiveAgreementStatus(item.status))
    .reduce((sum, item) => sum + asNumber(item.total_value), 0);
  const brokenAgreements = (agreements ?? []).filter((item) => item.status === "broken").length;
  const completedAgreements = (agreements ?? []).filter((item) => isPaidAgreementStatus(item.status)).length;

  const activePromises = (promises ?? []).filter((item) => item.status === "active").length;
  const activePromisesValue = (promises ?? [])
    .filter((item) => item.status === "active")
    .reduce((sum, item) => sum + asNumber(item.promised_value), 0);
  const brokenPromises = (promises ?? []).filter((item) => item.status === "broken").length;

  const pendingApprovals = (approvals ?? []).filter((item) => item.status === "pending").length;
  const today = startOfToday().toISOString().slice(0, 10);
  const todayContacts = (contacts ?? []).filter((item) => item.contacted_at?.slice(0, 10) === today).length;

  return {
    total_portfolio_value: totalPortfolioValue,
    total_recovered: totalRecovered,
    active_cases: activeCases,
    active_agreements: activeAgreements,
    active_agreements_value: activeAgreementsValue,
    broken_agreements: brokenAgreements,
    completed_agreements: completedAgreements,
    active_promises: activePromises,
    active_promises_value: activePromisesValue,
    broken_promises: brokenPromises,
    pending_approvals: pendingApprovals,
    today_contacts: todayContacts,
  };
}

async function fetchRecoveryFunnel(tenantId: string): Promise<FunnelItem[]> {
  const [cases, debts] = await Promise.all([
    expectData(
      supabase.from("collection_cases").select("id, debtor_id, stage, created_at, deleted_at").eq("tenant_id", tenantId).is("deleted_at", null),
      "recovery_funnel:cases"
    ) as Promise<Pick<CollectionCaseRow, "id" | "debtor_id" | "stage" | "created_at" | "deleted_at">[] | null>,
    expectData(
      supabase.from("debts").select("debtor_id, original_amount, total_amount, status, deleted_at").eq("tenant_id", tenantId).is("deleted_at", null),
      "recovery_funnel:debts"
    ) as Promise<Pick<DebtRow, "debtor_id" | "original_amount" | "total_amount" | "status" | "deleted_at">[] | null>,
  ]);

  const debtByDebtor = aggregateActiveDebtsByDebtor(debts ?? []);
  const latestCaseByDebtor = new Map<string, Pick<CollectionCaseRow, "debtor_id" | "stage" | "created_at" | "deleted_at">>();

  for (const currentCase of cases ?? []) {
    if (!currentCase.debtor_id || !isActiveCase(currentCase)) continue;

    const existing = latestCaseByDebtor.get(currentCase.debtor_id);
    const existingCreatedAt = existing?.created_at ? new Date(existing.created_at).getTime() : 0;
    const currentCreatedAt = currentCase.created_at ? new Date(currentCase.created_at).getTime() : 0;

    if (!existing || currentCreatedAt >= existingCreatedAt) {
      latestCaseByDebtor.set(currentCase.debtor_id, currentCase);
    }
  }

  const grouped = new Map<string, FunnelItem>();
  for (const currentCase of latestCaseByDebtor.values()) {
    const current = grouped.get(currentCase.stage) ?? {
      stage: currentCase.stage,
      case_count: 0,
      total_value: 0,
    };
    current.case_count += 1;
    current.total_value += currentCase.debtor_id
      ? debtByDebtor.get(currentCase.debtor_id)?.total_original_amount ?? 0
      : 0;
    grouped.set(currentCase.stage, current);
  }

  return Array.from(grouped.values()).sort((a, b) => b.case_count - a.case_count);
}

async function fetchAgingAnalysis(tenantId: string): Promise<AgingItem[]> {
  const debts = await expectData(
    supabase.from("debts").select("days_overdue, total_amount, status").eq("tenant_id", tenantId).is("deleted_at", null),
    "aging_analysis:debts"
  ) as Pick<DebtRow, "days_overdue" | "total_amount" | "status">[] | null;

  const grouped = new Map<string, AgingItem>();
  for (const debt of debts ?? []) {
    if (isPaidDebtStatus(debt.status)) continue;
    const bucket = getAgingBucket(asNumber(debt.days_overdue));
    const current = grouped.get(bucket) ?? {
      bucket,
      case_count: 0,
      total_value: 0,
    };
    current.case_count += 1;
    current.total_value += asNumber(debt.total_amount);
    grouped.set(bucket, current);
  }

  const bucketOrder = ["0", "1-30", "31-60", "61-90", "91-180", "181-360", "360+"];
  return Array.from(grouped.values()).sort(
    (a, b) => bucketOrder.indexOf(a.bucket) - bucketOrder.indexOf(b.bucket)
  );
}

async function fetchWalletProductivity(tenantId: string): Promise<WalletItem[]> {
  const [portfolios, cases, debts, boletos] = await Promise.all([
    expectData(
      supabase.from("client_portfolios").select("id, name").eq("tenant_id", tenantId).eq("status", "ativa"),
      "wallet_productivity:client_portfolios"
    ) as Promise<PortfolioRow[] | null>,
    expectData(
      supabase.from("collection_cases").select("id, debtor_id, portfolio_id, stage, created_at, deleted_at").eq("tenant_id", tenantId).is("deleted_at", null),
      "wallet_productivity:cases"
    ) as Promise<Pick<CollectionCaseRow, "id" | "debtor_id" | "portfolio_id" | "stage" | "created_at" | "deleted_at">[] | null>,
    expectData(
      supabase.from("debts").select("debtor_id, portfolio_id, original_amount, total_amount, status, deleted_at").eq("tenant_id", tenantId).is("deleted_at", null),
      "wallet_productivity:debts"
    ) as Promise<Pick<DebtRow, "debtor_id" | "portfolio_id" | "original_amount" | "total_amount" | "status" | "deleted_at">[] | null>,
    expectData(
      supabase.from("boletos").select("case_id, paid_value, status").eq("tenant_id", tenantId),
      "wallet_productivity:boletos"
    ) as Promise<Pick<BoletoRow, "case_id" | "paid_value" | "status">[] | null>,
  ]);

  const latestCaseByDebtor = new Map<string, Pick<CollectionCaseRow, "id" | "debtor_id" | "portfolio_id" | "stage" | "created_at" | "deleted_at">>();
  for (const currentCase of cases ?? []) {
    if (!currentCase.debtor_id || !isActiveCase(currentCase)) continue;

    const existing = latestCaseByDebtor.get(currentCase.debtor_id);
    const existingCreatedAt = existing?.created_at ? new Date(existing.created_at).getTime() : 0;
    const currentCreatedAt = currentCase.created_at ? new Date(currentCase.created_at).getTime() : 0;

    if (!existing || currentCreatedAt >= existingCreatedAt) {
      latestCaseByDebtor.set(currentCase.debtor_id, currentCase);
    }
  }

  const portfolioCaseIds = new Map<string, Set<string>>();
  for (const currentCase of latestCaseByDebtor.values()) {
    if (!currentCase.portfolio_id) continue;
    const ids = portfolioCaseIds.get(currentCase.portfolio_id) ?? new Set<string>();
    ids.add(currentCase.id);
    portfolioCaseIds.set(currentCase.portfolio_id, ids);
  }

  const activeDebts = (debts ?? []).filter((debt) => isActiveDebt(debt));

  const result = (portfolios ?? []).map((portfolio) => {
    const caseIds = portfolioCaseIds.get(portfolio.id) ?? new Set<string>();
    const totalValue = activeDebts
      .filter((debt) => debt.portfolio_id === portfolio.id)
      .reduce((sum, debt) => sum + asNumber(debt.original_amount), 0);
    const recoveredValue = (boletos ?? [])
      .filter((boleto) => boleto.status === "paid" && boleto.case_id && caseIds.has(boleto.case_id))
      .reduce((sum, boleto) => sum + asNumber(boleto.paid_value), 0);

    return {
      id: portfolio.id,
      name: portfolio.name,
      active_cases: caseIds.size,
      total_value: totalValue,
      recovered_value: recoveredValue,
    };
  });

  return result.sort((a, b) => b.active_cases - a.active_cases);
}

async function fetchRecentCases(tenantId: string): Promise<RecentCase[]> {
  const [caseRows, debtRows] = await Promise.all([
    expectData(
      supabase
        .from("collection_cases")
        .select(
          "id, debtor_id, portfolio_id, total_debt, stage, assigned_to, assigned_type, contact_score, priority, next_action, next_action_date, last_contact_at, recovery_score, created_at, deleted_at, debtors(name, document_number)"
        )
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      "recent_cases:cases"
    ) as Promise<CollectionCaseRow[] | null>,
    expectData(
      supabase
        .from("debts")
        .select("debtor_id, original_amount, total_amount, status, deleted_at")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null),
      "recent_cases:debts"
    ) as Promise<Array<Pick<DebtRow, "debtor_id" | "original_amount" | "total_amount" | "status" | "deleted_at">> | null>,
  ]);

  const activeDebtAggregates = aggregateActiveDebtsByDebtor(debtRows ?? []);
  const latestCaseByDebtor = new Map<string, CollectionCaseRow>();

  for (const currentCase of caseRows ?? []) {
    if (!currentCase.debtor_id || !isActiveCase(currentCase)) continue;
    if (!latestCaseByDebtor.has(currentCase.debtor_id)) {
      latestCaseByDebtor.set(currentCase.debtor_id, currentCase);
    }
  }

  return Array.from(latestCaseByDebtor.values()).map((currentCase) => {
    const debtAggregate = currentCase.debtor_id
      ? activeDebtAggregates.get(currentCase.debtor_id)
      : undefined;

    return {
      id: currentCase.id,
      debtor_id: currentCase.debtor_id ?? "",
      debtor_name: currentCase.debtors?.name ?? "N/A",
      debtor_document: currentCase.debtors?.document_number ?? "",
      total_debt: debtAggregate?.total_original_amount ?? 0,
      debt_count: debtAggregate?.debt_count ?? 0,
      stage: currentCase.stage,
      assigned_to: currentCase.assigned_to,
      assigned_type: currentCase.assigned_type,
      portfolio_id: currentCase.portfolio_id,
      contact_score: asNumber(currentCase.contact_score),
      priority: currentCase.priority,
      next_action: currentCase.next_action,
      next_action_date: currentCase.next_action_date,
      last_contact_at: currentCase.last_contact_at,
      recovery_score: currentCase.recovery_score,
    };
  });
}

function useDashboardQuery<T>(
  key: string,
  queryFn: (tenantId: string) => Promise<T>,
  refetchMs = 300000,
  enabled = true
) {
  const { tenantId } = useAuth();

  return useQuery<T>({
    queryKey: ["dashboard", key, tenantId],
    queryFn: () => queryFn(tenantId!),
    enabled: enabled && !!tenantId,
    refetchInterval: refetchMs,
    staleTime: 60000,
  });
}

export function useExecutiveSummary(dateFrom?: string, dateTo?: string) {
  const { tenantId } = useAuth();

  // Realtime: dashboard atualiza quando cases, debts ou pagamentos mudam
  useRealtimeSync({
    channelName: `dashboard-sync-${tenantId}`,
    tables: EXECUTIVE_REALTIME_TABLES,
    queryKeys: [
      ["dashboard", "executive_summary", tenantId!],
      ["dashboard", "recovery_funnel", tenantId!],
      ["dashboard", "aging_analysis", tenantId!],
      ["dashboard", "wallet_productivity", tenantId!],
      ["dashboard", "recent_cases", tenantId!],
      ["executive-portfolio-cards", tenantId!],
    ],
    enabled: !!tenantId,
  });

  return useDashboardQuery<ExecutiveSummary>(
    "executive_summary",
    (tid) => fetchExecutiveSummary(tid, dateFrom, dateTo),
    300000
  );
}

export function useRecoveryFunnel() {
  return useDashboardQuery<FunnelItem[]>("recovery_funnel", fetchRecoveryFunnel, 300000);
}

export function useAgingAnalysis() {
  return useDashboardQuery<AgingItem[]>("aging_analysis", fetchAgingAnalysis, 300000);
}

export function useWalletProductivity() {
  return useDashboardQuery<WalletItem[]>("wallet_productivity", fetchWalletProductivity, 300000);
}

export function useOperationalAlerts() {
  const { tenantId } = useAuth();

  useRealtimeSync({
    channelName: `operational-dashboard-sync-${tenantId}`,
    tables: OPERATIONAL_REALTIME_TABLES,
    queryKeys: [
      ["dashboard", "operational_alerts", tenantId!],
      ["dashboard", "promises_due_today", tenantId!],
      ["dashboard", "boletos_due_today", tenantId!],
      ["dashboard", "recent_cases", tenantId!],
    ],
    enabled: !!tenantId,
  });

  return useDashboardQuery<OperationalAlerts>(
    "operational_alerts",
    async (tenantId) => {
      const today = startOfToday();
      const tomorrow = new Date(today);
      tomorrow.setDate(today.getDate() + 1);
      const sevenDaysAgo = new Date(today);
      sevenDaysAgo.setDate(today.getDate() - 7);

      const [promises, boletos, approvals, tasks, cases, handoffs] = await Promise.all([
        expectData(
          supabase.from("case_promises").select("status, promised_date").eq("tenant_id", tenantId),
          "operational_alerts:promises"
        ) as Promise<Array<Pick<PromiseRow, "status" | "promised_date">> | null>,
        expectData(
          supabase.from("boletos").select("status, due_date, overdue_days").eq("tenant_id", tenantId),
          "operational_alerts:boletos"
        ) as Promise<Array<Pick<BoletoRow, "status" | "due_date" | "overdue_days">> | null>,
        expectData(
          supabase.from("approval_requests_v2").select("status, deadline_at").eq("tenant_id", tenantId),
          "operational_alerts:approvals"
        ) as Promise<ApprovalRow[] | null>,
        expectData(
          supabase.from("case_tasks").select("status, due_at").eq("tenant_id", tenantId),
          "operational_alerts:tasks"
        ) as Promise<Array<{ status: string | null; due_at: string | null }> | null>,
        expectData(
          supabase.from("collection_cases").select("stage, last_contact_at").eq("tenant_id", tenantId).is("deleted_at", null),
          "operational_alerts:cases"
        ) as Promise<Array<Pick<CollectionCaseRow, "stage" | "last_contact_at">> | null>,
        expectData(
          supabase.from("ai_handoff_summaries" as any).select("human_status").eq("tenant_id", tenantId).eq("human_status", "waiting"),
          "operational_alerts:handoffs"
        ) as Promise<Array<{ human_status: string }> | null>,
      ]);

      return {
        promises_due_today: (promises ?? []).filter((item) => item.status === "active" && item.promised_date === today.toISOString().slice(0, 10)).length,
        promises_overdue: (promises ?? []).filter((item) => item.status === "active" && item.promised_date && item.promised_date < today.toISOString().slice(0, 10)).length,
        boletos_due_today: (boletos ?? []).filter((item) => item.due_date === today.toISOString().slice(0, 10)).length,
        boletos_overdue_recent: (boletos ?? []).filter((item) => item.status === "overdue" && asNumber(item.overdue_days) <= 7).length,
        pending_approvals: (approvals ?? []).filter((item) => item.status === "pending").length,
        urgent_approvals: (approvals ?? []).filter((item) => item.status === "pending" && item.deadline_at && new Date(item.deadline_at) <= new Date(Date.now() + 12 * 60 * 60 * 1000)).length,
        pending_handoffs: (handoffs ?? []).length,
        overdue_tasks: (tasks ?? []).filter((item) => item.status === "open" && item.due_at && new Date(item.due_at) < new Date()).length,
        cases_without_contact_7d: (cases ?? []).filter((item) => !CLOSED_CASE_STAGES.has(item.stage) && item.last_contact_at && new Date(item.last_contact_at) < sevenDaysAgo).length,
      };
    },
    120000
  );
}

export function usePromisesDueToday() {
  return useDashboardQuery<PromiseDueToday[]>(
    "promises_due_today",
    async (tenantId) => {
      const data = await expectData(
        supabase
          .from("case_promises")
          .select("id, case_id, promised_value, promised_date, status, collection_cases(id, debtors(name))")
          .eq("tenant_id", tenantId)
          .eq("status", "active")
          .lte("promised_date", startOfToday().toISOString().slice(0, 10))
          .order("promised_date", { ascending: true })
          .limit(50),
        "promises_due_today"
      ) as Array<
        PromiseRow & {
          collection_cases?: {
            id?: string | null;
            debtors?: { name?: string | null } | null;
          } | null;
        }
      > | null;

      return (data ?? []).map((item) => ({
        id: item.id ?? "",
        case_id: item.case_id ?? "",
        promised_value: asNumber(item.promised_value),
        promised_date: item.promised_date ?? "",
        status: item.status ?? "unknown",
        debtor_name: item.collection_cases?.debtors?.name ?? "N/A",
        case_number: item.collection_cases?.id ?? item.case_id ?? "",
        is_overdue: Boolean(item.promised_date && item.promised_date < startOfToday().toISOString().slice(0, 10)),
      }));
    },
    120000
  );
}

export function useBoletosDueToday() {
  return useDashboardQuery<BoletoDueToday[]>(
    "boletos_due_today",
    async (tenantId) => {
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(0, 0, 0, 0);

      const data = await expectData(
        supabase
          .from("boletos")
          .select("id, boleto_number, case_id, value, due_date, status, sent_via, alert_sent_due_day, collection_cases(id, debtors(name))")
          .eq("tenant_id", tenantId)
          .in("status", ["sent", "issued", "overdue"])
          .lte("due_date", tomorrow.toISOString().slice(0, 10))
          .order("due_date", { ascending: true })
          .limit(50),
        "boletos_due_today"
      ) as Array<
        BoletoRow & {
          id: string;
          collection_cases?: {
            id?: string | null;
            debtors?: { name?: string | null } | null;
          } | null;
        }
      > | null;

      return (data ?? []).map((item) => ({
        id: item.id,
        boleto_number: item.boleto_number ?? "",
        case_id: item.case_id ?? "",
        value: asNumber(item.value),
        due_date: item.due_date ?? "",
        status: item.status ?? "unknown",
        sent_via: item.sent_via ?? null,
        alert_sent_due_day: Boolean(item.alert_sent_due_day),
        debtor_name: item.collection_cases?.debtors?.name ?? "N/A",
        case_number: item.collection_cases?.id ?? item.case_id ?? "",
        is_overdue: Boolean(item.due_date && item.due_date < startOfToday().toISOString().slice(0, 10)),
      }));
    },
    120000
  );
}

export function useRecentCases() {
  return useDashboardQuery<RecentCase[]>("recent_cases", fetchRecentCases, 120000);
}

// Re-exportado de lib/formatting.ts (fonte única de verdade)
export { formatCurrency } from "@/lib/formatting";

export const STAGE_LABELS: Record<string, string> = {
  novo: "Novo",
  contato_inicial: "Contato Inicial",
  em_negociacao: "Em Negociação",
  proposta_enviada: "Proposta Enviada",
  acordo: "Acordo",
  pagamento: "Pagamento",
  inadimplente: "Inadimplente",
  encerrado: "Encerrado",
  juridico: "Jurídico",
  contestacao: "Contestação",
};

export const STAGE_COLORS: Record<string, string> = {
  novo: "bg-muted-foreground",
  contato_inicial: "bg-[hsl(var(--status-info))]",
  em_negociacao: "bg-[hsl(var(--status-pending))]",
  proposta_enviada: "bg-[hsl(var(--status-warning))]",
  acordo: "bg-[hsl(var(--stage-agreement))]",
  pagamento: "bg-[hsl(var(--status-success))]",
  inadimplente: "bg-[hsl(var(--status-danger))]",
  encerrado: "bg-muted-foreground",
  juridico: "bg-[hsl(var(--stage-legal))]",
  contestacao: "bg-[hsl(var(--status-pending))]",
};
