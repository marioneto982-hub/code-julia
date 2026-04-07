import { guardedHandler, adminClient, okResponse, errorResponse, corsHeaders } from "../_shared/guardrails.ts";

// ─── Column-name normalisation ────────────────────────────────────────────────
// Returns a canonical field name or null if the header is not recognised.

const COLUMN_MAP: [RegExp, string][] = [
  [/^nome\s*completo\s*\*?\s*$|^nome\s*\*?\s*$/i,                        "name"],
  [/^cpf\s*\*?\s*$|^cpf\/cnpj\s*\*?\s*$/i,                              "document_number"],
  [/^tel\.?\s*principal\s*\*?\s*$|^telefone\s*principal\s*\*?\s*$/i,     "phone_primary"],
  [/^tel\.?\s*secund[aá]rio\s*\*?\s*$|^telefone\s*secund[aá]rio\s*\*?\s*$/i, "phone_secondary"],
  [/^endere[cç]o\s*\*?\s*$/i,                                            "address"],
  [/^e-mail\s*\*?\s*$|^email\s*\*?\s*$/i,                               "email"],
  [/^valor\s*parcela\s*\*?\s*$|^valor\s*original\s*\*?\s*$|^valor\s*da\s*parcela\s*\*?\s*$/i, "valor_parcela"],
  [/^vencimento\s*\*?\s*$/i,                                             "due_date"],
  [/^n[oº]\.?\s*parcela\s*\*?\s*$|^num\.?\s*parcela\s*\*?\s*$/i,        "installment_number"],
  [/^n[oº]\.?\s*contrato\s*\*?\s*$/i,                                   "contract_number"],
  [/^produto\s*\*?\s*$/i,                                                "product"],
  [/^saldo\s*atualizado\s*\*?\s*$/i,                                     "updated_balance"],
  [/^observa[cç][oõ]es\s*\*?\s*$/i,                                     "notes"],
  [/^dias\s*atraso\s*\*?\s*$|^dias\s*em\s*atraso\s*\*?\s*$/i,           "days_overdue"],
];

function normaliseHeader(raw: string): string | null {
  const trimmed = raw.trim();
  for (const [pattern, field] of COLUMN_MAP) {
    if (pattern.test(trimmed)) return field;
  }
  return null;
}

// ─── Format detection ─────────────────────────────────────────────────────────

const PARCELA_SIGNALS = new Set(["valor_parcela", "due_date", "installment_number"]);

// ─── Instruction-row filter ───────────────────────────────────────────────────
const INSTRUCTION_PATTERN = /como usar|recuperacrm|passo[\s\d]/i;

// ─── Value bounds ─────────────────────────────────────────────────────────────
const MIN_VALOR = 0.01;
const MAX_VALOR = 99_999.99;

// ─── Batch size ───────────────────────────────────────────────────────────────
const BATCH_SIZE = 500;
// Max concurrent CPF groups processed in parallel inside a batch
const GROUP_CONCURRENCY = 20;

function detectParcelasFormat(rows: Record<string, string>[]): boolean {
  if (!rows.length) return false;
  const sampleKeys = Object.keys(rows[0]);
  return sampleKeys.some(k => {
    const canonical = normaliseHeader(k);
    return canonical !== null && PARCELA_SIGNALS.has(canonical);
  });
}

// ─── Value helpers ────────────────────────────────────────────────────────────

function cleanCpf(v: string): string {
  return (v || "").replace(/\D/g, "");
}

function isValidCpfCnpj(digits: string): boolean {
  if (digits.length !== 11 && digits.length !== 14) return false;
  if (!/^\d+$/.test(digits)) return false;
  if (/^(\d)\1+$/.test(digits)) return false; // reject 00000000000, 11111111111, etc.
  return true;
}

function parseAmount(v: string | undefined): number {
  if (!v) return 0;
  // Handle both "1.234,56" (pt-BR) and "1234.56" (en-US)
  const cleaned = v.replace(/[R$\s]/g, "").trim();
  if (cleaned.includes(",")) {
    return parseFloat(cleaned.replace(/\./g, "").replace(",", ".")) || 0;
  }
  return parseFloat(cleaned.replace(/,/g, "")) || 0;
}

function parseDate(v: string | undefined): string | null {
  if (!v) return null;
  const str = v.trim();
  // ISO datetime or date: "2025-12-16T00:00:00.000Z" or "2025-12-16"
  // Removed $ anchor so time components after the date are ignored
  const ymd = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  // dd/mm/yyyy with optional time component: "16/12/2025" or "16/12/2025 00:00:00"
  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  // Excel serial number (days since 1900-01-01)
  const num = parseFloat(str);
  if (!isNaN(num) && num > 30000 && num < 60000) {
    const d = new Date((num - 25569) * 86400 * 1000);
    if (!isNaN(d.getTime())) return d.toISOString().split("T")[0];
  }
  return null;
}

// Normalise a row: map raw column headers → canonical field names
function normaliseRow(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const canonical = normaliseHeader(k);
    if (canonical) out[canonical] = v?.trim() ?? "";
  }
  return out;
}

// ─── Parcelas import ──────────────────────────────────────────────────────────

interface ParcelaGroup {
  cpf: string;
  name: string;
  phone_primary?: string;
  phone_secondary?: string;
  address?: string;
  email?: string;
  notes?: string;
  parcelas: Array<{
    valor_parcela: number;
    due_date: string | null;
    installment_number: string;
    contract_number: string;
    product: string;
    updated_balance: number;
    raw: Record<string, string>;
  }>;
}

interface LegacyCaseInput {
  external_id?: string;
  debtor?: {
    name?: string;
    cpf_cnpj?: string;
    phone_primary?: string;
    phone_secondary?: string;
    email?: string;
    address?: string;
    city?: string;
    state?: string;
    zip_code?: string;
    notes?: string;
  };
  debt?: {
    original_value?: number | string;
    current_balance?: number | string;
    due_date?: string;
    contract_number?: string;
    debt_origin?: string;
  };
  metadata?: {
    priority?: string;
    tags?: string[];
  };
}

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizePriority(priority?: string): "alta" | "media" | "baixa" {
  if (priority === "alta" || priority === "high") return "alta";
  if (priority === "baixa" || priority === "low") return "baixa";
  return "media";
}

async function recordImportRow(
  sb: ReturnType<typeof adminClient>,
  input: {
    batchId: string;
    tenantId: string;
    rowNumber: number;
    rawData: unknown;
    mappedData?: Record<string, unknown>;
    validationStatus: "valid" | "alert" | "invalid";
    duplicationStatus?: "new" | "exact_duplicate" | "possible_duplicate" | "conflict";
    strategyApplied?: string | null;
    processed: boolean;
    errors?: unknown[];
    resultingDebtorId?: string | null;
    resultingDebtId?: string | null;
    resultingCaseId?: string | null;
  },
) {
  const payload = {
    batch_id: input.batchId,
    tenant_id: input.tenantId,
    row_number: input.rowNumber,
    raw_data: input.rawData,
    mapped_data: input.mappedData ?? null,
    validation_status: input.validationStatus,
    duplication_status: input.duplicationStatus ?? "new",
    strategy_applied: input.strategyApplied ?? null,
    processed: input.processed,
    processed_at: input.processed ? new Date().toISOString() : null,
    errors: input.errors?.length ? input.errors : null,
    resulting_debtor_id: input.resultingDebtorId ?? null,
    resulting_debt_id: input.resultingDebtId ?? null,
    resulting_case_id: input.resultingCaseId ?? null,
  };

  const { error } = await sb.from("import_rows").insert(payload);
  if (error) {
    console.error(`[api-import-cases] falha ao registrar import_row ${input.rowNumber}: ${error.message}`);
  }
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

async function recordImportRowsBulk(
  sb: ReturnType<typeof adminClient>,
  rows: Array<{
    batchId: string;
    tenantId: string;
    rowNumber: number;
    rawData: unknown;
    mappedData?: Record<string, unknown>;
    validationStatus: "valid" | "alert" | "invalid";
    duplicationStatus?: "new" | "exact_duplicate" | "possible_duplicate" | "conflict";
    strategyApplied?: string | null;
    processed: boolean;
    errors?: unknown[];
    resultingDebtorId?: string | null;
    resultingDebtId?: string | null;
    resultingCaseId?: string | null;
  }>,
) {
  if (!rows.length) return;
  const payload = rows.map((input) => ({
    batch_id: input.batchId,
    tenant_id: input.tenantId,
    row_number: input.rowNumber,
    raw_data: input.rawData,
    mapped_data: input.mappedData ?? null,
    validation_status: input.validationStatus,
    duplication_status: input.duplicationStatus ?? "new",
    strategy_applied: input.strategyApplied ?? null,
    processed: input.processed,
    processed_at: input.processed ? new Date().toISOString() : null,
    errors: input.errors?.length ? input.errors : null,
    resulting_debtor_id: input.resultingDebtorId ?? null,
    resulting_debt_id: input.resultingDebtId ?? null,
    resulting_case_id: input.resultingCaseId ?? null,
  }));
  for (const chunk of chunkArray(payload, BATCH_SIZE)) {
    const { error } = await sb.from("import_rows").insert(chunk);
    if (error) {
      console.error(`[api-import-cases] falha ao registrar import_rows em lote: ${error.message}`);
    }
  }
}

async function importParcelaRows(
  sb: ReturnType<typeof adminClient>,
  rows: Record<string, string>[],
  tenantId: string,
  portfolioId: string | null,
  duplicateStrategy: string,
): Promise<{ imported: number; debtors: number; duplicates: number; errors: string[] }> {

  const errors: string[] = [];
  const groups = new Map<string, ParcelaGroup>();

  // ── 1. Group rows by CPF ─────────────────────────────────────────────────
  for (const raw of rows) {
    const row = normaliseRow(raw);
    const cpf = cleanCpf(row.document_number || "");
    if (!isValidCpfCnpj(cpf)) continue; // skip header/instruction rows
    if (INSTRUCTION_PATTERN.test(row.name || "")) continue; // skip instruction rows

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
    // Update contact info from later rows if currently empty
    if (!g.name || g.name === "Devedor") g.name = row.name || "Devedor";
    if (!g.phone_primary && row.phone_primary) g.phone_primary = row.phone_primary;
    if (!g.phone_secondary && row.phone_secondary) g.phone_secondary = row.phone_secondary;
    if (!g.address && row.address) g.address = row.address;
    if (!g.email && row.email) g.email = row.email;

    g.parcelas.push({
      valor_parcela: parseAmount(row.valor_parcela),
      due_date: parseDate(row.due_date),
      installment_number: row.installment_number || "",
      contract_number: row.contract_number || "",
      product: row.product || "",
      updated_balance: parseAmount(row.updated_balance),
      raw: row,
    });
  }

  // ── 2. Persist each group — parallel with concurrency cap ──────────────
  let importedCases = 0;
  let newDebtors = 0;
  let duplicateCount = 0;

  // Process one CPF group; returns counters + per-group errors
  const processGroup = async (cpf: string, group: ParcelaGroup): Promise<{
    imported: number; isNew: number; isDuplicate: number; groupErrors: string[];
  }> => {
    const groupErrors: string[] = [];
    let imported = 0; let isNew = 0; let isDuplicate = 0;
    try {
      // Find existing debtor
      const { data: existing } = await sb
        .from("debtors")
        .select("id")
        .eq("document_number", cpf)
        .eq("tenant_id", tenantId)
        .maybeSingle();

      let debtorId: string;

      if (existing) {
        isDuplicate = 1;
        if (duplicateStrategy === "ignore_duplicate") return { imported, isNew, isDuplicate, groupErrors };
        debtorId = existing.id;
        if (duplicateStrategy === "update_debtor" || duplicateStrategy === "create_new") {
          await sb.from("debtors").update({
            ...(group.name ? { name: group.name } : {}),
            ...(group.phone_primary ? { phone_primary: group.phone_primary.replace(/\D/g, "") } : {}),
            ...(group.phone_secondary ? { phone_secondary: group.phone_secondary.replace(/\D/g, "") } : {}),
            ...(group.email ? { email: group.email.toLowerCase() } : {}),
            ...(group.address ? { address_street: group.address } : {}),
          }).eq("id", debtorId);
        }
      } else {
        const { data: created, error: createErr } = await sb
          .from("debtors")
          .upsert({
            tenant_id: tenantId,
            name: group.name,
            document_type: cpf.length === 14 ? "cnpj" : "cpf",
            document_number: cpf,
            phone_primary: group.phone_primary?.replace(/\D/g, "") || null,
            phone_secondary: group.phone_secondary?.replace(/\D/g, "") || null,
            email: group.email?.toLowerCase() || null,
            address_street: group.address || null,
            notes: group.notes || null,
          }, { onConflict: "document_number,tenant_id", ignoreDuplicates: true })
          .select("id")
          .maybeSingle();

        if (createErr) {
          groupErrors.push(`CPF ${cpf}: falha ao criar devedor — ${createErr?.message}`);
          return { imported, isNew, isDuplicate, groupErrors };
        }
        if (!created) {
          // Race condition: debtor inserted by a concurrent request — fetch the existing row
          const { data: raceFetch } = await sb
            .from("debtors")
            .select("id")
            .eq("document_number", cpf)
            .eq("tenant_id", tenantId)
            .single();
          if (!raceFetch) {
            groupErrors.push(`CPF ${cpf}: falha ao obter devedor após conflito de concorrência`);
            return { imported, isNew, isDuplicate, groupErrors };
          }
          debtorId = raceFetch.id;
          isDuplicate = 1;
        } else {
          debtorId = created.id;
          isNew = 1;
        }
      }

      // ── 3. Insert individual debt records (one per parcela) ──────────────
      const validParcelas = group.parcelas.filter(
        p => p.valor_parcela >= MIN_VALOR && p.valor_parcela <= MAX_VALOR,
      );
      if (validParcelas.length === 0) {
        groupErrors.push(`CPF ${cpf}: sem parcelas com valor válido`);
        return { imported, isNew, isDuplicate, groupErrors };
      }

      const totalDebt = validParcelas.reduce((acc, p) => acc + p.valor_parcela, 0);
      const maxUpdatedBalance = Math.max(...validParcelas.map(p => p.updated_balance || p.valor_parcela));

      const debtInserts = validParcelas.map(p => ({
        tenant_id: tenantId,
        debtor_id: debtorId,
        portfolio_id: portfolioId || null,
        original_amount: p.valor_parcela,
        total_amount: p.updated_balance > 0 ? p.updated_balance : p.valor_parcela,
        due_date: p.due_date || null,
        external_reference: p.contract_number || null,
        creditor_name: p.product || null,
        metadata: {
          installment_number: p.installment_number,
          contract_number: p.contract_number,
          product: p.product,
        },
      }));

      const { error: debtErr } = await sb.from("debts").insert(debtInserts);
      if (debtErr) {
        groupErrors.push(`CPF ${cpf}: falha ao inserir dívidas — ${debtErr.message}`);
        return { imported, isNew, isDuplicate, groupErrors };
      }

      // ── 4. Create collection case ────────────────────────────────────────
      const { error: caseErr } = await sb.from("collection_cases").insert({
        tenant_id: tenantId,
        debtor_id: debtorId,
        portfolio_id: portfolioId || null,
        total_debt: maxUpdatedBalance > totalDebt ? maxUpdatedBalance : totalDebt,
        debts_count: validParcelas.length,
        priority: "media",
      });

      if (caseErr) {
        groupErrors.push(`CPF ${cpf}: falha ao criar caso — ${caseErr.message}`);
        return { imported, isNew, isDuplicate, groupErrors };
      }

      imported = 1;
    } catch (err) {
      groupErrors.push(`CPF ${cpf}: erro inesperado — ${String(err)}`);
    }
    return { imported, isNew, isDuplicate, groupErrors };
  };

  // Run groups in parallel chunks of GROUP_CONCURRENCY to avoid saturating DB connections
  const entries = [...groups.entries()];
  for (let i = 0; i < entries.length; i += GROUP_CONCURRENCY) {
    const chunk = entries.slice(i, i + GROUP_CONCURRENCY);
    const results = await Promise.all(chunk.map(([cpf, group]) => processGroup(cpf, group)));
    for (const r of results) {
      importedCases += r.imported;
      newDebtors    += r.isNew;
      duplicateCount += r.isDuplicate;
      errors.push(...r.groupErrors);
    }
  }

  return {
    imported: importedCases,
    debtors: newDebtors,
    duplicates: duplicateCount,
    errors,
  };
}

// ─── Handler ──────────────────────────────────────────────────────────────────

Deno.serve(guardedHandler("api-import-cases", async (req) => {
  const supabase = adminClient();

  // ── Auth via API key ──────────────────────────────────────────────────────
  const authHeader = req.headers.get("authorization") || "";
  const bearerValue = authHeader.replace("Bearer ", "").trim();
  if (!bearerValue) return errorResponse("Authorization required", 401);

  let tenantId: string | null = null;
  let importedBy: string | null = null;
  let actorType: "api_key" | "user" = "api_key";
  let keyRecord: { id: string; total_requests?: number | null } | null = null;

  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(bearerValue));
  const keyHash = Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, "0")).join("");

  const { data: maybeApiKey } = await supabase
    .from("api_keys")
    .select("*")
    .eq("key_hash", keyHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (maybeApiKey) {
    if (maybeApiKey.expires_at && new Date(maybeApiKey.expires_at) < new Date()) {
      return errorResponse("API key expired", 401);
    }
    if (!maybeApiKey.permissions.includes("import")) {
      return errorResponse("API key lacks 'import' permission", 403);
    }
    tenantId = maybeApiKey.company_id;
    importedBy = maybeApiKey.created_by;
    keyRecord = { id: maybeApiKey.id, total_requests: maybeApiKey.total_requests };
  } else {
    const { data: authUser, error: authError } = await supabase.auth.getUser(bearerValue);
    if (authError || !authUser?.user?.id) return errorResponse("Invalid or revoked API key", 401);
    actorType = "user";
    importedBy = authUser.user.id;
    const { data: profile } = await supabase
      .from("profiles")
      .select("tenant_id")
      .eq("user_id", authUser.user.id)
      .maybeSingle();
    tenantId = profile?.tenant_id ?? null;
    if (!tenantId) return errorResponse("Tenant not found for authenticated user", 403);
  }

  if (keyRecord) {
    await supabase.from("api_keys").update({
      last_used_at: new Date().toISOString(),
      last_used_ip: req.headers.get("x-forwarded-for") || "unknown",
      total_requests: (keyRecord.total_requests || 0) + 1,
    }).eq("id", keyRecord.id);
  }
  const body = await req.json();
  const { cases, rows, options } = body;
  const tenantIdValue = tenantId as string;

  const duplicateStrategy: string = options?.duplicate_strategy || "create_new";
  const portfolioId: string | null = options?.portfolio_id || null;

  // ── Route: parcelas-por-linha ─────────────────────────────────────────────
  // Triggered when caller sends `rows` array OR when `cases` contains
  // objects that look like spreadsheet rows (have parcela-signal columns).
  const inputRows: Record<string, string>[] | null =
    Array.isArray(rows) ? rows :
    Array.isArray(cases) && cases.length > 0 && detectParcelasFormat(cases) ? cases :
    null;

  if (inputRows !== null) {
    if (inputRows.length === 0) return errorResponse("rows array must not be empty", 400);
    if (inputRows.length > 5000) return errorResponse("Maximum 5000 rows per request", 400);

    // ── Batching: process at most BATCH_SIZE rows per call ─────────────────
    const offset: number =
      typeof body.offset === "number" && body.offset >= 0 ? body.offset : 0;
    const totalRows = inputRows.length;
    const batchRows = inputRows.slice(offset, offset + BATCH_SIZE);
    const hasMore = offset + BATCH_SIZE < totalRows;
    const nextOffset = hasMore ? offset + BATCH_SIZE : null;

    // Create import batch record
    const { data: batch } = await supabase.from("import_batches").insert({
      tenant_id: tenantIdValue,
      file_name: `api-parcelas-${new Date().toISOString()}`,
      total_rows: totalRows,
      status: "processing",
      imported_by: importedBy,
      strategy: duplicateStrategy,
      column_mapping: {},
    }).select("id").single();

    const result = await importParcelaRows(
      supabase, batchRows, tenantIdValue, portfolioId, duplicateStrategy,
    );

    if (batch?.id) {
      await supabase.from("import_batches").update({
        status: result.errors.length === batchRows.length ? "failed" : "completed",
        valid_rows: result.imported,
        invalid_rows: result.errors.length,
        processed_at: new Date().toISOString(),
      }).eq("id", batch.id);
    }

    await supabase.from("audit_logs").insert({
      tenant_id: tenantIdValue,
      entity_type: "import_batch",
      entity_id: batch?.id || null,
      action: "api.import_parcelas",
      action_description: `Importação parcelas: ${result.imported} casos, ${result.debtors} devedores novos, ${result.duplicates} duplicados (lote offset=${offset})`,
      actor_type: actorType,
      source: "api-import-cases",
      criticality: "medium",
    });

    return new Response(
      JSON.stringify({
        format: "parcelas_por_linha",
        import_batch_id: batch?.id || null,
        imported: result.imported,
        debtors: result.debtors,
        duplicates: result.duplicates,
        errors: result.errors.slice(0, 100),
        total: totalRows,
        hasMore,
        nextOffset,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json", "API-Version": "1.1.0" } },
    );
  }

  // ── Route: legacy cases format ────────────────────────────────────────────
  if (!cases || !Array.isArray(cases) || cases.length === 0) {
    return errorResponse("cases or rows array is required and must not be empty", 400);
  }
  if (cases.length > 1000) return errorResponse("Maximum 1000 cases per request", 400);

  const { data: batch, error: batchError } = await supabase.from("import_batches").insert({
    tenant_id: tenantIdValue,
    file_name: `api-import-${new Date().toISOString()}`,
    total_rows: cases.length,
    status: "processing",
    imported_by: importedBy,
    strategy: duplicateStrategy,
    column_mapping: {},
  }).select().single();

  if (batchError) return errorResponse("Failed to create import batch", 500);

  let successCount = 0;
  let errorCount = 0;
  let duplicateCount = 0;
  let newDebtorsCount = 0;
  const errors: Array<{ index: number; external_id: string; error: string }> = [];
  const importRowsBuffer: Parameters<typeof recordImportRowsBulk>[1] = [];
  type PreparedCase = {
    idx: number;
    rowNumber: number;
    externalId: string;
    cpf: string;
    dueDate: string;
    originalAmount: number;
    totalAmount: number;
    mappedData: Record<string, unknown>;
    source: LegacyCaseInput;
    duplicationStatus: "new" | "exact_duplicate";
  };
  const prepared: PreparedCase[] = [];
  const cpfSet = new Set<string>();

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i] as LegacyCaseInput;
    const cpf = cleanCpf(c.debtor?.cpf_cnpj || "");
    const dueDate = parseDate(c.debt?.due_date);
    const originalAmount = parseAmount(String(c.debt?.original_value ?? ""));
    const totalAmount = parseAmount(String(c.debt?.current_balance ?? c.debt?.original_value ?? ""));
    const mappedData = {
      name: c.debtor?.name || null,
      cpf_cnpj: cpf || null,
      original_value: originalAmount,
      current_balance: totalAmount,
      due_date: dueDate,
      contract_number: c.debt?.contract_number || null,
      debt_origin: c.debt?.debt_origin || null,
    };

    if (!cpf || !isValidCpfCnpj(cpf) || !c.debtor?.name || !originalAmount || originalAmount < MIN_VALOR) {
      errors.push({ index: i, external_id: c.external_id || "", error: "Missing or invalid required fields: debtor.cpf_cnpj, debtor.name, debt.original_value" });
      errorCount++;
      importRowsBuffer.push({ batchId: batch.id, tenantId: tenantIdValue, rowNumber: i + 1, rawData: c, mappedData, validationStatus: "invalid", strategyApplied: duplicateStrategy, processed: false, errors: [{ message: "Missing or invalid required fields: debtor.cpf_cnpj, debtor.name, debt.original_value" }] });
      continue;
    }
    if (!dueDate) {
      errors.push({ index: i, external_id: c.external_id || "", error: "Missing or invalid required field: debt.due_date" });
      errorCount++;
      importRowsBuffer.push({ batchId: batch.id, tenantId: tenantIdValue, rowNumber: i + 1, rawData: c, mappedData, validationStatus: "invalid", strategyApplied: duplicateStrategy, processed: false, errors: [{ message: "Missing or invalid required field: debt.due_date" }] });
      continue;
    }
    prepared.push({ idx: i, rowNumber: i + 1, externalId: c.external_id || "", cpf, dueDate, originalAmount, totalAmount, mappedData, source: c, duplicationStatus: "new" });
    cpfSet.add(cpf);
  }

  const cpfs = [...cpfSet];
  const blockedCpf = new Set<string>();
  for (const cpfChunk of chunkArray(cpfs, BATCH_SIZE)) {
    const { data: restrictions } = await supabase
      .from("debtor_restrictions")
      .select("cpf_cnpj, restriction_type")
      .in("cpf_cnpj", cpfChunk)
      .eq("active", true)
      .eq("company_id", tenantIdValue);
    for (const restriction of restrictions || []) {
      if (["deceased", "civilly_incapable", "judicial_protection"].includes(restriction.restriction_type)) {
        blockedCpf.add(restriction.cpf_cnpj);
      }
    }
  }

  const toPersist = prepared.filter((item) => {
    if (!blockedCpf.has(item.cpf)) return true;
    errors.push({ index: item.idx, external_id: item.externalId, error: "Blocked by restriction" });
    errorCount++;
    importRowsBuffer.push({ batchId: batch.id, tenantId: tenantIdValue, rowNumber: item.rowNumber, rawData: item.source, mappedData: item.mappedData, validationStatus: "alert", strategyApplied: duplicateStrategy, processed: false, errors: [{ message: "Blocked by restriction" }] });
    return false;
  });

  const existingCpf = new Set<string>();
  for (const cpfChunk of chunkArray(cpfs, BATCH_SIZE)) {
    const { data: debtorsChunk } = await supabase.from("debtors")
      .select("document_number")
      .eq("tenant_id", tenantIdValue)
      .in("document_number", cpfChunk);
    (debtorsChunk || []).forEach((d) => existingCpf.add(d.document_number));
  }

  toPersist.forEach((item) => {
    if (existingCpf.has(item.cpf)) {
      item.duplicationStatus = "exact_duplicate";
      duplicateCount++;
    }
  });

  const activeRows = toPersist.filter((item) => {
    if (!(item.duplicationStatus === "exact_duplicate" && duplicateStrategy === "ignore_duplicate")) return true;
    errors.push({ index: item.idx, external_id: item.externalId, error: "Duplicate debtor skipped by duplicate_strategy=ignore_duplicate" });
    errorCount++;
    importRowsBuffer.push({ batchId: batch.id, tenantId: tenantIdValue, rowNumber: item.rowNumber, rawData: item.source, mappedData: item.mappedData, validationStatus: "alert", duplicationStatus: "exact_duplicate", strategyApplied: duplicateStrategy, processed: false, errors: [{ message: "Duplicate debtor skipped by duplicate_strategy=ignore_duplicate" }] });
    return false;
  });

  const uniqueByCpf = new Map<string, PreparedCase>();
  activeRows.forEach((item) => { if (!uniqueByCpf.has(item.cpf)) uniqueByCpf.set(item.cpf, item); });
  const debtorUpserts = [...uniqueByCpf.values()].map((item) => ({
    tenant_id: tenantIdValue,
    name: item.source.debtor?.name,
    document_type: item.cpf.length === 14 ? "cnpj" : "cpf",
    document_number: item.cpf,
    phone_primary: item.source.debtor?.phone_primary?.replace(/\D/g, "") || null,
    phone_secondary: item.source.debtor?.phone_secondary?.replace(/\D/g, "") || null,
    email: item.source.debtor?.email?.toLowerCase() || null,
    address_street: item.source.debtor?.address || null,
    address_city: item.source.debtor?.city || null,
    address_state: item.source.debtor?.state?.toUpperCase() || null,
    address_zip: item.source.debtor?.zip_code?.replace(/\D/g, "") || null,
    notes: item.source.debtor?.notes || null,
  }));

  for (const chunk of chunkArray(debtorUpserts, BATCH_SIZE)) {
    const { error: upsertError } = await supabase.from("debtors").upsert(chunk, {
      onConflict: "document_number,tenant_id",
      ignoreDuplicates: duplicateStrategy !== "update_debtor",
    });
    if (upsertError) return errorResponse(`Failed to upsert debtors: ${upsertError.message}`, 500);
  }

  newDebtorsCount = [...uniqueByCpf.keys()].filter((cpf) => !existingCpf.has(cpf)).length;
  const debtorMap = new Map<string, string>();
  for (const cpfChunk of chunkArray([...uniqueByCpf.keys()], BATCH_SIZE)) {
    const { data: debtorsChunk, error: debtorsMapError } = await supabase.from("debtors")
      .select("id, document_number")
      .eq("tenant_id", tenantIdValue)
      .in("document_number", cpfChunk);
    if (debtorsMapError) return errorResponse(`Failed to map debtors: ${debtorsMapError.message}`, 500);
    (debtorsChunk || []).forEach((d) => debtorMap.set(d.document_number, d.id));
  }

  const debtInserts = activeRows.map((item) => ({
    tenant_id: tenantIdValue,
    debtor_id: debtorMap.get(item.cpf),
    portfolio_id: portfolioId || null,
    original_amount: item.originalAmount,
    total_amount: item.totalAmount > 0 ? item.totalAmount : item.originalAmount,
    due_date: item.dueDate,
    external_reference: item.source.debt?.contract_number || item.externalId || null,
    creditor_name: item.source.debt?.debt_origin || null,
    metadata: { external_id: item.externalId || null, source: "api-import-cases" },
  })).filter((row) => !!row.debtor_id);

  for (const chunk of chunkArray(debtInserts, BATCH_SIZE)) {
    const { error: debtError } = await supabase.from("debts").insert(chunk);
    if (debtError) return errorResponse(`Failed to create debts: ${debtError.message}`, 500);
  }

  const caseInserts = activeRows.map((item) => ({
    tenant_id: tenantIdValue,
    debtor_id: debtorMap.get(item.cpf),
    portfolio_id: portfolioId || null,
    total_debt: item.totalAmount > 0 ? item.totalAmount : item.originalAmount,
    debts_count: 1,
    priority: normalizePriority(item.source.metadata?.priority),
    tags: Array.isArray(item.source.metadata?.tags) ? item.source.metadata?.tags : [],
  })).filter((row) => !!row.debtor_id);

  for (const chunk of chunkArray(caseInserts, BATCH_SIZE)) {
    const { error: caseError } = await supabase.from("collection_cases").insert(chunk);
    if (caseError) return errorResponse(`Failed to create collection cases: ${caseError.message}`, 500);
  }

  successCount = caseInserts.length;
  importRowsBuffer.push(...activeRows.map((item) => ({
    batchId: batch.id,
    tenantId: tenantIdValue,
    rowNumber: item.rowNumber,
    rawData: item.source,
    mappedData: item.mappedData,
    validationStatus: item.duplicationStatus === "exact_duplicate" ? "alert" as const : "valid" as const,
    duplicationStatus: item.duplicationStatus,
    strategyApplied: duplicateStrategy,
    processed: true,
    resultingDebtorId: debtorMap.get(item.cpf) || null,
  })));
  await recordImportRowsBulk(supabase, importRowsBuffer);

  await supabase.from("import_batches").update({
    status: errorCount === cases.length ? "failed" : "completed",
    valid_rows: successCount,
    invalid_rows: errorCount,
    processed_at: new Date().toISOString(),
  }).eq("id", batch.id);

  await supabase.from("audit_logs").insert({
    tenant_id: tenantIdValue,
    entity_type: "import_batch",
    entity_id: batch.id,
    action: "api.import",
    action_description: `API import: ${successCount} success, ${errorCount} errors, ${newDebtorsCount} new debtors, ${duplicateCount} duplicates out of ${cases.length} cases`,
    actor_type: actorType,
    source: "api",
    criticality: "medium",
  });

  const responseStatus = errorCount === cases.length ? 422 : 202;

  return new Response(
    JSON.stringify({
      import_batch_id: batch.id,
      status: errorCount === cases.length ? "failed" : errorCount > 0 ? "completed_with_errors" : "completed",
      total: cases.length,
      success: successCount,
      duplicates: duplicateCount,
      debtors: newDebtorsCount,
      errors: errorCount,
      error_details: errors.slice(0, 50),
    }),
    { status: responseStatus, headers: { ...corsHeaders, "Content-Type": "application/json", "API-Version": "1.1.0" } },
  );
}));
