import { guardedHandler, adminClient, okResponse, errorResponse, corsHeaders } from "../_shared/guardrails.ts";

// ─── Column-name normalisation ────────────────────────────────────────────────
// Returns a canonical field name or null if the header is not recognised.

const COLUMN_MAP: [RegExp, string][] = [
  [/^nome\s*completo\*?$|^nome\*?$/i,                        "name"],
  [/^cpf\*?$|^cpf\/cnpj\*?$/i,                              "document_number"],
  [/^tel\.?\s*principal\*?$|^telefone\s*principal\*?$/i,     "phone_primary"],
  [/^tel\.?\s*secund[aá]rio\*?$|^telefone\s*secund[aá]rio\*?$/i, "phone_secondary"],
  [/^endere[cç]o\*?$/i,                                      "address"],
  [/^e-mail\*?$|^email\*?$/i,                                "email"],
  [/^valor\s*parcela\*?$|^valor\s*original\*?$|^valor\s*da\s*parcela\*?$/i, "valor_parcela"],
  [/^vencimento\*?$/i,                                       "due_date"],
  [/^n[oº]\.?\s*parcela\*?$|^num\.?\s*parcela\*?$/i,        "installment_number"],
  [/^n[oº]\.?\s*contrato\*?$/i,                             "contract_number"],
  [/^produto\*?$/i,                                          "product"],
  [/^saldo\s*atualizado\*?$/i,                               "updated_balance"],
  [/^observa[cç][oõ]es\*?$/i,                               "notes"],
  [/^dias\s*atraso\*?$|^dias\s*em\s*atraso\*?$/i,           "days_overdue"],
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
const BATCH_SIZE = 50;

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
  // dd/mm/yyyy  or  yyyy-mm-dd
  const dmy = v.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  const ymd = v.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymd) return `${ymd[1]}-${ymd[2].padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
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

  // ── 2. Persist each group ────────────────────────────────────────────────
  let importedCases = 0;
  let newDebtors = 0;
  let duplicateCount = 0;

  for (const [cpf, group] of groups) {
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
        duplicateCount++;
        if (duplicateStrategy === "ignore_duplicate") continue;
        debtorId = existing.id;
        // Update debtor contact info if strategy allows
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
          errors.push(`CPF ${cpf}: falha ao criar devedor — ${createErr?.message}`);
          continue;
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
            errors.push(`CPF ${cpf}: falha ao obter devedor após conflito de concorrência`);
            continue;
          }
          debtorId = raceFetch.id;
          duplicateCount++;
        } else {
          debtorId = created.id;
          newDebtors++;
        }
      }

      // ── 3. Insert individual debt records (one per parcela) ──────────────
      const validParcelas = group.parcelas.filter(
        p => p.valor_parcela >= MIN_VALOR && p.valor_parcela <= MAX_VALOR,
      );
      if (validParcelas.length === 0) {
        errors.push(`CPF ${cpf}: sem parcelas com valor válido`);
        continue;
      }

      const totalDebt = validParcelas.reduce((acc, p) => acc + p.valor_parcela, 0);
      const maxUpdatedBalance = Math.max(...validParcelas.map(p => p.updated_balance || p.valor_parcela));

      const debtInserts = validParcelas.map(p => ({
        tenant_id: tenantId,
        debtor_id: debtorId,
        portfolio_id: portfolioId || null,
        original_amount: p.valor_parcela,
        total_amount: p.updated_balance > 0 ? p.updated_balance : p.valor_parcela,
        due_date: p.due_date || new Date().toISOString().split("T")[0],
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
        errors.push(`CPF ${cpf}: falha ao inserir dívidas — ${debtErr.message}`);
        continue;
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
        errors.push(`CPF ${cpf}: falha ao criar caso — ${caseErr.message}`);
        continue;
      }

      importedCases++;
    } catch (err) {
      errors.push(`CPF ${cpf}: erro inesperado — ${String(err)}`);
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
  const apiKey = authHeader.replace("Bearer ", "");
  if (!apiKey) return errorResponse("API key required", 401);

  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(apiKey));
  const keyHash = Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, "0")).join("");

  const { data: keyRecord, error: keyError } = await supabase
    .from("api_keys").select("*").eq("key_hash", keyHash).is("revoked_at", null).single();

  if (keyError || !keyRecord) return errorResponse("Invalid or revoked API key", 401);

  if (keyRecord.expires_at && new Date(keyRecord.expires_at) < new Date()) {
    return errorResponse("API key expired", 401);
  }
  if (!keyRecord.permissions.includes("import")) {
    return errorResponse("API key lacks 'import' permission", 403);
  }

  await supabase.from("api_keys").update({
    last_used_at: new Date().toISOString(),
    last_used_ip: req.headers.get("x-forwarded-for") || "unknown",
    total_requests: (keyRecord.total_requests || 0) + 1,
  }).eq("id", keyRecord.id);

  const tenantId: string = keyRecord.company_id;
  const body = await req.json();
  const { cases, rows, options } = body;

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
      tenant_id: tenantId,
      file_name: `api-parcelas-${new Date().toISOString()}`,
      total_rows: totalRows,
      status: "processing",
      imported_by: keyRecord.created_by,
      strategy: duplicateStrategy,
      column_mapping: {},
    }).select("id").single();

    const result = await importParcelaRows(
      supabase, batchRows, tenantId, portfolioId, duplicateStrategy,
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
      tenant_id: tenantId,
      entity_type: "import_batch",
      entity_id: batch?.id || null,
      action: "api.import_parcelas",
      action_description: `Importação parcelas: ${result.imported} casos, ${result.debtors} devedores novos, ${result.duplicates} duplicados (lote offset=${offset})`,
      actor_type: "api_key",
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
    tenant_id: tenantId,
    file_name: `api-import-${new Date().toISOString()}`,
    total_rows: cases.length,
    status: "processing",
    imported_by: keyRecord.created_by,
    strategy: duplicateStrategy,
    column_mapping: {},
  }).select().single();

  if (batchError) return errorResponse("Failed to create import batch", 500);

  let successCount = 0;
  let errorCount = 0;
  const errors: Array<{ index: number; external_id: string; error: string }> = [];

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    try {
      if (!c.debtor?.cpf_cnpj || !c.debtor?.name || !c.debt?.original_value) {
        errors.push({ index: i, external_id: c.external_id || "", error: "Missing required fields: debtor.cpf_cnpj, debtor.name, debt.original_value" });
        errorCount++;
        continue;
      }

      const { data: restrictions } = await supabase.from("debtor_restrictions")
        .select("id, restriction_type")
        .eq("cpf_cnpj", c.debtor.cpf_cnpj.replace(/\D/g, ""))
        .eq("active", true)
        .eq("company_id", tenantId);

      if (restrictions && restrictions.length > 0) {
        const hardBlock = restrictions.some((r: Record<string, string>) =>
          ["deceased", "civilly_incapable", "judicial_protection"].includes(r.restriction_type),
        );
        if (hardBlock) {
          errors.push({ index: i, external_id: c.external_id || "", error: `Blocked by restriction: ${restrictions[0].restriction_type}` });
          errorCount++;
          continue;
        }
      }

      await supabase.from("import_rows").insert({
        batch_id: batch.id, tenant_id: tenantId, row_number: i + 1, raw_data: c, status: "valid",
      });
      successCount++;
    } catch (err) {
      errors.push({ index: i, external_id: c.external_id || "", error: String(err) });
      errorCount++;
    }
  }

  await supabase.from("import_batches").update({
    status: errorCount === cases.length ? "failed" : "completed",
    valid_rows: successCount,
    invalid_rows: errorCount,
    processed_at: new Date().toISOString(),
  }).eq("id", batch.id);

  await supabase.from("audit_logs").insert({
    tenant_id: tenantId,
    entity_type: "import_batch",
    entity_id: batch.id,
    action: "api.import",
    action_description: `API import: ${successCount} success, ${errorCount} errors out of ${cases.length} cases`,
    actor_type: "api_key",
    source: "api",
    criticality: "medium",
  });

  return new Response(
    JSON.stringify({
      import_batch_id: batch.id,
      status: errorCount === cases.length ? "failed" : "completed",
      total: cases.length,
      success: successCount,
      errors: errorCount,
      error_details: errors.slice(0, 50),
    }),
    { status: 202, headers: { ...corsHeaders, "Content-Type": "application/json", "API-Version": "1.0.0" } },
  );
}));
