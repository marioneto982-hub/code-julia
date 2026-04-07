import {
  adminClient,
  corsHeaders,
  errorResponse,
  guardedHandler,
} from "../_shared/guardrails.ts";
import { getCallerContext } from "../_shared/auth.ts";
import { parseImportDueDate } from "../_shared/import-due-date.ts";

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

const PARCELA_SIGNALS = new Set(["valor_parcela", "due_date", "installment_number"]);
const INSTRUCTION_PATTERN = /como usar|recuperacrm|passo[\s\d]/i;
const TOTAL_PLANILHA_PATTERN =
  /total\s*(da\s*)?planilha|total\s*geral|^total\s*$/i;

/** BigInt via construtor: compatível com cheque TS mesmo se target &lt; ES2020 no IDE. */
const B0 = BigInt(0);
const B1 = BigInt(1);
const B100 = BigInt(100);
const MIN_VALOR_CENTS = B1;
const MAX_VALOR_CENTS = BigInt(999_999_999);
const MAX_ROWS_PER_REQUEST = 500;

const IMPORT_STRATEGIES = new Set([
  "create_new",
  "update_debtor",
  "consolidate_debt",
  "mark_conflict",
  "ignore_duplicate",
  "skipped",
]);

function normaliseImportStrategy(raw: string): string {
  return IMPORT_STRATEGIES.has(raw) ? raw : "create_new";
}

function normaliseHeader(raw: string): string | null {
  const trimmed = raw.trim();
  for (const [pattern, field] of COLUMN_MAP) {
    if (pattern.test(trimmed)) return field;
  }
  return null;
}

function detectParcelasFormat(rows: Record<string, string>[]): boolean {
  if (!rows.length) return false;
  const sampleKeys = Object.keys(rows[0]);
  return sampleKeys.some((k) => {
    const canonical = normaliseHeader(k);
    return canonical !== null && PARCELA_SIGNALS.has(canonical);
  });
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

/** Precisão monetária: centavos em bigint (sem float). */
function parseBRLToCents(v: string | undefined): bigint {
  if (!v) return B0;
  const cleaned = v.replace(/[R$\s]/g, "").trim();
  if (!cleaned) return B0;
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
  if (!intPart && !fracPart) return B0;
  const cents = BigInt(intPart || "0") * B100 + BigInt(fracPart.padStart(2, "0").slice(0, 2));
  return neg ? -cents : cents;
}

function centsToNumericString(cents: bigint): string {
  const neg = cents < B0;
  const v = neg ? -cents : cents;
  const intPart = v / B100;
  const frac = (v % B100).toString().padStart(2, "0");
  return `${neg ? "-" : ""}${intPart}.${frac}`;
}

function isTotalPlanilhaRow(row: Record<string, string>): boolean {
  const nome = (row.name || "").trim();
  if (TOTAL_PLANILHA_PATTERN.test(nome)) return true;
  const doc = cleanCpf(row.document_number || "");
  if (!doc && /total/i.test(nome)) return true;
  return false;
}

function rowNumberFrom(raw: Record<string, string>, fallback: number): number {
  const n = raw._rowNumber ?? raw.__rowNumber;
  if (n !== undefined && n !== "") {
    const x = parseInt(String(n), 10);
    if (Number.isFinite(x)) return x;
  }
  return fallback;
}

type ErrorDetail = { row_number: number | null; document: string | null; error: string };

async function resolveTenant(
  req: Request,
  supabase: ReturnType<typeof adminClient>,
): Promise<
  { ok: true; tenantId: string; userId: string | null; via: "jwt" | "api_key" } | {
    ok: false;
    response: Response;
  }
> {
  const jwtCtx = await getCallerContext(req, supabase);
  if (jwtCtx.ok) {
    return { ok: true, tenantId: jwtCtx.tenantId, userId: jwtCtx.userId, via: "jwt" };
  }

  const authHeader = req.headers.get("authorization") || "";
  const apiKey = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!apiKey) {
    return { ok: false, response: errorResponse("Autenticação necessária (JWT ou API key)", 401) };
  }

  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(apiKey));
  const keyHash = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0")).join("");

  const { data: keyRecord, error: keyError } = await supabase
    .from("api_keys")
    .select("*")
    .eq("key_hash", keyHash)
    .is("revoked_at", null)
    .single();

  if (keyError || !keyRecord) {
    return { ok: false, response: errorResponse("API key inválida ou revogada", 401) };
  }
  if (keyRecord.expires_at && new Date(keyRecord.expires_at) < new Date()) {
    return { ok: false, response: errorResponse("API key expirada", 401) };
  }
  if (!keyRecord.permissions?.includes?.("import")) {
    return { ok: false, response: errorResponse("API key sem permissão import", 403) };
  }

  await supabase.from("api_keys").update({
    last_used_at: new Date().toISOString(),
    last_used_ip: req.headers.get("x-forwarded-for") || "unknown",
    total_requests: (keyRecord.total_requests || 0) + 1,
  }).eq("id", keyRecord.id);

  return {
    ok: true,
    tenantId: keyRecord.company_id as string,
    userId: keyRecord.created_by as string | null,
    via: "api_key",
  };
}

async function getOrCreateDebtor(
  sb: ReturnType<typeof adminClient>,
  tenantId: string,
  cpf: string,
  group: {
    name: string;
    phone_primary?: string;
    phone_secondary?: string;
    address?: string;
    email?: string;
    notes?: string;
  },
  duplicateStrategy: string,
): Promise<
  { ok: true; debtorId: string; isNew: boolean; skipped: boolean } | { ok: false; error: string }
> {
  const { data: existing } = await sb
    .from("debtors")
    .select("id")
    .eq("document_number", cpf)
    .eq("tenant_id", tenantId)
    .is("deleted_at", null)
    .maybeSingle();

  if (existing) {
    if (duplicateStrategy === "ignore_duplicate") {
      return { ok: true, debtorId: existing.id, isNew: false, skipped: true };
    }
    if (duplicateStrategy === "update_debtor" || duplicateStrategy === "create_new") {
      await sb.from("debtors").update({
        ...(group.name ? { name: group.name } : {}),
        ...(group.phone_primary
          ? { phone_primary: group.phone_primary.replace(/\D/g, "") }
          : {}),
        ...(group.phone_secondary
          ? { phone_secondary: group.phone_secondary.replace(/\D/g, "") }
          : {}),
        ...(group.email ? { email: group.email.toLowerCase() } : {}),
        ...(group.address ? { address_street: group.address } : {}),
        updated_at: new Date().toISOString(),
      }).eq("id", existing.id);
    }
    return { ok: true, debtorId: existing.id, isNew: false, skipped: false };
  }

  const { data: created, error: createErr } = await sb
    .from("debtors")
    .insert({
      tenant_id: tenantId,
      name: group.name || "Devedor",
      document_type: cpf.length === 14 ? "cnpj" : "cpf",
      document_number: cpf,
      phone_primary: group.phone_primary?.replace(/\D/g, "") || null,
      phone_secondary: group.phone_secondary?.replace(/\D/g, "") || null,
      email: group.email?.toLowerCase() || null,
      address_street: group.address || null,
      notes: group.notes || null,
    })
    .select("id")
    .single();

  if (createErr) {
    if (createErr.code === "23505") {
      const { data: again } = await sb
        .from("debtors")
        .select("id")
        .eq("document_number", cpf)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .maybeSingle();
      if (again) return { ok: true, debtorId: again.id, isNew: false, skipped: false };
    }
    return { ok: false, error: createErr.message };
  }
  return { ok: true, debtorId: created!.id, isNew: true, skipped: false };
}

async function getOrCreateActiveCase(
  sb: ReturnType<typeof adminClient>,
  tenantId: string,
  debtorId: string,
  portfolioId: string | null,
): Promise<{ ok: true; caseId: string } | { ok: false; error: string }> {
  let q = sb
    .from("collection_cases")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("debtor_id", debtorId)
    .is("deleted_at", null)
    .not(
      "stage",
      "in",
      "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)",
    );

  q = portfolioId ? q.eq("portfolio_id", portfolioId) : q.is("portfolio_id", null);

  const { data: found } = await q.maybeSingle();
  if (found) return { ok: true, caseId: found.id };

  const { data: ins, error } = await sb
    .from("collection_cases")
    .insert({
      tenant_id: tenantId,
      debtor_id: debtorId,
      portfolio_id: portfolioId,
      stage: "novo",
      priority: "media",
      total_debt: 0,
      debts_count: 0,
      assigned_type: "ai",
    })
    .select("id")
    .single();

  if (error) return { ok: false, error: error.message };
  return { ok: true, caseId: ins!.id };
}

type ParcelaRow = {
  valorCents: bigint;
  totalCents: bigint;
  dueIso: string;
  installment_number: string;
  contract_number: string;
  product: string;
  rowNum: number;
};

async function importParcelasChunk(
  sb: ReturnType<typeof adminClient>,
  rowsIn: Record<string, string>[],
  tenantId: string,
  portfolioId: string | null,
  duplicateStrategy: string,
  importBatchId: string,
): Promise<{
  debtsInserted: number;
  newDebtors: number;
  duplicates: number;
  errors: string[];
  error_details: ErrorDetail[];
  caseIds: Set<string>;
}> {
  const errors: string[] = [];
  const error_details: ErrorDetail[] = [];
  const caseIds = new Set<string>();
  let debtsInserted = 0;
  let newDebtors = 0;
  let duplicates = 0;

  type Group = {
    cpf: string;
    name: string;
    phone_primary?: string;
    phone_secondary?: string;
    address?: string;
    email?: string;
    notes?: string;
    parcelas: ParcelaRow[];
  };

  const groups = new Map<string, Group>();

  for (let i = 0; i < rowsIn.length; i++) {
    const raw = rowsIn[i];
    const row = normaliseRow(raw);
    if (isTotalPlanilhaRow(row)) continue;

    const cpf = cleanCpf(row.document_number || "");
    if (!isValidCpfCnpj(cpf)) {
      // Only report error if the row has BOTH a name and a value — otherwise it's
      // a footer/summary/blank row that should be silently skipped.
      const hasName = (row.name || "").trim().length > 1;
      const hasValue = parseBRLToCents(row.valor_parcela) > B0;
      if (hasName && hasValue) {
        const rowNumEarly = rowNumberFrom(raw, i + 1);
        const msg = "CPF/CNPJ inválido ou ausente";
        error_details.push({
          row_number: rowNumEarly,
          document: (row.document_number || "").trim() || null,
          error: msg,
        });
        errors.push(`Linha ${rowNumEarly} | ${msg}`);
      }
      continue;
    }
    if (INSTRUCTION_PATTERN.test(row.name || "")) continue;

    const rowNum = rowNumberFrom(raw, i + 1);
    const valorCents = parseBRLToCents(row.valor_parcela);
    const updatedCents = parseBRLToCents(row.updated_balance);
    const totalCents = updatedCents > B0 ? updatedCents : valorCents;

    if (valorCents < MIN_VALOR_CENTS || valorCents > MAX_VALOR_CENTS) {
      const msg = `Valor da parcela inválido (fora do intervalo permitido)`;
      error_details.push({ row_number: rowNum, document: cpf, error: msg });
      errors.push(`Linha ${rowNum} | ${cpf} | ${msg}`);
      continue;
    }

    const due = parseImportDueDate(row.due_date, rowNum);
    if (due.ok === false) {
      error_details.push({ row_number: rowNum, document: cpf, error: due.message });
      errors.push(`Linha ${rowNum} | ${cpf} | ${due.message}`);
      continue;
    }

    if (!groups.has(cpf)) {
      groups.set(cpf, {
        cpf,
        name: row.name || "Devedor",
        phone_primary: row.phone_primary || undefined,
        phone_secondary: row.phone_secondary || undefined,
        address: row.address || undefined,
        email: row.email || undefined,
        notes: row.notes || undefined,
        parcelas: [],
      });
    }
    const g = groups.get(cpf)!;
    if (!g.name || g.name === "Devedor") g.name = row.name || "Devedor";
    if (!g.phone_primary && row.phone_primary) g.phone_primary = row.phone_primary;
    if (!g.phone_secondary && row.phone_secondary) g.phone_secondary = row.phone_secondary;
    if (!g.address && row.address) g.address = row.address;
    if (!g.email && row.email) g.email = row.email;

    g.parcelas.push({
      valorCents,
      totalCents,
      dueIso: due.iso,
      installment_number: row.installment_number || "",
      contract_number: row.contract_number || "",
      product: row.product || "",
      rowNum,
    });
  }

  const CONC = 15;
  const entries = [...groups.entries()];
  for (let i = 0; i < entries.length; i += CONC) {
    const chunk = entries.slice(i, i + CONC);
    await Promise.all(chunk.map(async ([cpf, group]) => {
      const d = await getOrCreateDebtor(sb, tenantId, cpf, group, duplicateStrategy);
      if (d.ok === false) {
        const r0 = group.parcelas[0]?.rowNum ?? 0;
        error_details.push({
          row_number: r0 || null,
          document: cpf,
          error: d.error,
        });
        errors.push(`CPF ${cpf}: ${d.error}`);
        return;
      }
      if (d.skipped && duplicateStrategy === "ignore_duplicate") {
        duplicates += 1;
      }
      if (d.isNew) newDebtors += 1;

      const caseR = await getOrCreateActiveCase(sb, tenantId, d.debtorId, portfolioId);
      if (caseR.ok === false) {
        const r0 = group.parcelas[0]?.rowNum ?? 0;
        error_details.push({
          row_number: r0 || null,
          document: cpf,
          error: `caso — ${caseR.error}`,
        });
        errors.push(`CPF ${cpf}: caso — ${caseR.error}`);
        return;
      }
      caseIds.add(caseR.caseId);

      const today = new Date();
      const debtRows = group.parcelas.map((p) => {
        const dueDate = new Date(p.dueIso);
        const diffMs = today.getTime() - dueDate.getTime();
        const daysOverdue = Math.max(0, Math.floor(diffMs / 86_400_000));
        return {
        tenant_id: tenantId,
        debtor_id: d.debtorId,
        portfolio_id: portfolioId,
        original_amount: centsToNumericString(p.valorCents),
        total_amount: centsToNumericString(p.valorCents),
        interest_amount: "0",
        penalty_amount: "0",
        days_overdue: daysOverdue,
        due_date: p.dueIso,
        external_reference: p.contract_number || null,
        creditor_name: p.product || null,
        metadata: {
          import_batch_id: importBatchId,
          installment_number: p.installment_number,
          contract_number: p.contract_number,
          product: p.product,
          source_row: p.rowNum,
        },
      };
      });

      const { error: insErr } = await sb.from("debts").insert(debtRows);
      if (insErr) {
        for (const p of group.parcelas) {
          error_details.push({
            row_number: p.rowNum,
            document: cpf,
            error: `Dívida — ${insErr.message}`,
          });
        }
        errors.push(`CPF ${cpf}: dívidas — ${insErr.message}`);
        return;
      }
      debtsInserted += debtRows.length;

      await sb.rpc("sync_collection_case_totals_from_debts", { p_case_id: caseR.caseId });
    }));
  }

  return { debtsInserted, newDebtors, duplicates, errors, error_details, caseIds };
}

async function runReconciliation(
  sb: ReturnType<typeof adminClient>,
  tenantId: string,
  portfolioId: string | null,
  importBatchId: string,
  expected: {
    expected_debt_count: number;
    expected_distinct_debtors: number;
    expected_sum_original: string;
    expected_active_cases?: number;
  },
): Promise<{ ok: boolean; message: string; actual: Record<string, unknown> }> {
  const bid = importBatchId;
  const { data: statRows, error: e1 } = await sb.rpc("import_batch_debt_stats", {
    p_tenant_id: tenantId,
    p_import_batch_id: bid,
  });

  if (e1) {
    return {
      ok: false,
      message: `Falha ao ler dívidas para reconciliação: ${e1.message}`,
      actual: {},
    };
  }

  const stats = Array.isArray(statRows) ? statRows[0] : statRows;
  const debtCount = Number(stats?.debt_count ?? 0);
  const distinctDebtors = Number(stats?.distinct_debtors ?? 0);
  const sumOrig = parseBRLToCents(String(stats?.sum_original ?? "0"));
  const expectedSum = parseBRLToCents(
    String(expected.expected_sum_original).replace(/\s/g, ""),
  );
  const sumMatch = sumOrig === expectedSum;

  const rawIds = stats?.debtor_ids;
  const debtorIds = Array.isArray(rawIds)
    ? rawIds.filter((x): x is string => typeof x === "string" && x.length > 0)
    : [];

  let activeCases = 0;
  if (portfolioId && debtorIds.length > 0) {
    const { count } = await sb
      .from("collection_cases")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("portfolio_id", portfolioId)
      .is("deleted_at", null)
      .not(
        "stage",
        "in",
        "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)",
      )
      .in("debtor_id", debtorIds);
    activeCases = count ?? 0;
  }

  const actual = {
    debt_count: debtCount,
    distinct_debtors: distinctDebtors,
    sum_original: centsToNumericString(sumOrig),
    active_cases_for_import_debtors: activeCases,
  };

  const problems: string[] = [];
  if (debtCount !== expected.expected_debt_count) {
    problems.push(
      `dívidas: esperado ${expected.expected_debt_count}, obtido ${debtCount}`,
    );
  }
  if (distinctDebtors !== expected.expected_distinct_debtors) {
    problems.push(
      `devedores distintos: esperado ${expected.expected_distinct_debtors}, obtido ${distinctDebtors}`,
    );
  }
  if (!sumMatch) {
    problems.push(
      `soma principal: esperado ${expected.expected_sum_original} (${expectedSum}), obtido ${centsToNumericString(sumOrig)} (${sumOrig})`,
    );
  }
  if (
    portfolioId &&
    expected.expected_active_cases != null &&
    activeCases !== expected.expected_active_cases
  ) {
    problems.push(
      `casos ativos (devedores do lote): esperado ${expected.expected_active_cases}, obtido ${activeCases}`,
    );
  }

  if (problems.length) {
    return {
      ok: false,
      message: `Reconciliação falhou: ${problems.join("; ")}`,
      actual,
    };
  }
  return { ok: true, message: "Reconciliação OK", actual };
}

Deno.serve(guardedHandler("api-import-cases", async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return errorResponse("Method not allowed", 405);
  }

  const supabase = adminClient();
  const auth = await resolveTenant(req, supabase);
  if (auth.ok === false) return auth.response;

  const { tenantId, userId } = auth;
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return errorResponse("JSON inválido", 400);
  }

  const cases = body.cases as Record<string, unknown>[] | undefined;
  const rows = body.rows as Record<string, string>[] | undefined;
  const options = (body.options || {}) as Record<string, unknown>;
  const duplicateStrategy = normaliseImportStrategy(
    String(options.duplicate_strategy || "create_new"),
  );
  const portfolioId = options.portfolio_id ? String(options.portfolio_id) : null;
  const importBatchIdIn = body.import_batch_id ? String(body.import_batch_id) : null;
  const finalize = body.finalize === true;
  const reconciliationIn = options.reconciliation as Record<string, unknown> | undefined;

  if (portfolioId) {
    const { data: pf } = await supabase
      .from("client_portfolios")
      .select("id")
      .eq("id", portfolioId)
      .eq("tenant_id", tenantId)
      .eq("status", "ativa")
      .maybeSingle();
    if (!pf) return errorResponse("Carteira (client_portfolio) inválida ou arquivada para este tenant", 400);
  }

  const inputRows: Record<string, string>[] | null = Array.isArray(rows)
    ? rows
    : Array.isArray(cases) && cases.length > 0 && detectParcelasFormat(cases as Record<string, string>[])
    ? cases as Record<string, string>[]
    : null;

  if (inputRows !== null) {
    if (inputRows.length === 0) return errorResponse("rows vazio", 400);
    if (inputRows.length > MAX_ROWS_PER_REQUEST) {
      return errorResponse(`Máximo ${MAX_ROWS_PER_REQUEST} linhas por requisição`, 400);
    }

    let batchId = importBatchIdIn;
    if (!batchId) {
      const totalFileRows = options.total_file_rows != null
        ? Number(options.total_file_rows)
        : inputRows.length;
      const ins = await supabase.from("import_batches").insert({
        tenant_id: tenantId,
        imported_by: userId,
        portfolio_id: portfolioId,
        file_name: `parcelas-web-${new Date().toISOString()}`,
        total_rows: Number.isFinite(totalFileRows) && totalFileRows > 0
          ? Math.floor(totalFileRows)
          : inputRows.length,
        status: "processing",
        global_strategy: duplicateStrategy,
        column_mapping: { format: "parcelas_por_linha" },
        reconciliation_expected: reconciliationIn || null,
      }).select("id").single();
      if (ins.error) return errorResponse(`Falha ao criar lote: ${ins.error.message}`, 500);
      batchId = ins.data!.id as string;
    } else {
      const { data: existing, error: exErr } = await supabase
        .from("import_batches")
        .select("id, tenant_id, reconciliation_expected")
        .eq("id", batchId)
        .single();
      if (exErr || !existing || existing.tenant_id !== tenantId) {
        return errorResponse("import_batch_id inválido", 400);
      }
    }

    const result = await importParcelasChunk(
      supabase,
      inputRows,
      tenantId,
      portfolioId,
      duplicateStrategy,
      batchId!,
    );

    const { data: batchAcc } = await supabase
      .from("import_batches")
      .select("imported_rows")
      .eq("id", batchId!)
      .single();
    const prevImported = Number(batchAcc?.imported_rows ?? 0) || 0;
    const newImportedTotal = prevImported + result.debtsInserted;

    let reconResult: Record<string, unknown> | null = null;
    let reconOk = true;
    let reconMessage = "";

    if (finalize) {
      const { data: batchRow } = await supabase
        .from("import_batches")
        .select("reconciliation_expected")
        .eq("id", batchId!)
        .single();

      const expected = batchRow?.reconciliation_expected as Record<string, unknown> | null;
      const expDebtCount = Number(expected?.expected_debt_count);
      if (!expected || !Number.isFinite(expDebtCount)) {
        await supabase.from("import_batches").update({
          status: "error",
          finished_at: new Date().toISOString(),
          imported_rows: newImportedTotal,
          reconciliation_result: { ok: false, error: "reconciliation_expected ausente no lote" },
        }).eq("id", batchId!);
        return new Response(
          JSON.stringify({
            ok: false,
            success: false,
            format: "parcelas_por_linha",
            import_batch_id: batchId,
            success_count: result.debtsInserted,
            imported: result.debtsInserted,
            debtors: result.newDebtors,
            duplicates: result.duplicates,
            errors: [...result.errors, "Finalize exige reconciliation no primeiro lote"],
            error_details: result.error_details,
            message: "Reconciliação obrigatória: envie options.reconciliation no primeiro POST (debt_count, distinct_debtors, sum_original).",
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      const rec = await runReconciliation(supabase, tenantId, portfolioId, batchId!, {
        expected_debt_count: expDebtCount,
        expected_distinct_debtors: Number(expected.expected_distinct_debtors),
        expected_sum_original: String(expected.expected_sum_original),
        expected_active_cases: expected.expected_active_cases != null
          ? Number(expected.expected_active_cases)
          : undefined,
      });
      reconResult = { ...rec.actual, ok: rec.ok, message: rec.message };
      reconOk = rec.ok;
      reconMessage = rec.message;

      await supabase.from("import_batches").update({
        status: reconOk ? "done" : "error",
        finished_at: new Date().toISOString(),
        imported_rows: newImportedTotal,
        valid_rows: newImportedTotal,
        invalid_rows: result.error_details.length,
        reconciliation_result: reconResult,
      }).eq("id", batchId!);
    } else {
      await supabase.from("import_batches").update({
        status: result.errors.length === inputRows.length ? "error" : "partially_done",
        imported_rows: newImportedTotal,
      }).eq("id", batchId!);
    }

    const baseOk = result.errors.length < inputRows.length && reconOk;
    return new Response(
      JSON.stringify({
        ok: baseOk,
        success: baseOk,
        success_count: result.debtsInserted,
        imported: result.debtsInserted,
        debtors: result.newDebtors,
        duplicates: result.duplicates,
        errors: result.errors.slice(0, 200),
        error_details: result.error_details.slice(0, 200),
        format: "parcelas_por_linha",
        import_batch_id: batchId,
        finalize,
        reconciliation_ok: finalize ? reconOk : undefined,
        reconciliation_message: finalize ? reconMessage : undefined,
        reconciliation: finalize ? reconResult : undefined,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json", "API-Version": "1.2.0" } },
    );
  }

  if (!cases || !Array.isArray(cases) || cases.length === 0) {
    return errorResponse("Informe rows (parcelas) ou cases", 400);
  }

  return errorResponse("Formato cases legado: use rows com colunas de parcelas", 400);
}, { unhandledErrorStatus: 200 }));
