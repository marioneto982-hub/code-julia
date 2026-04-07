/**
 * import-debtors-spreadsheet
 *
 * Recebe multipart/form-data com:
 *   - file:      arquivo .xlsx
 *   - store_id:  UUID da loja
 *   - tenant_id: UUID do tenant
 *
 * Colunas esperadas na planilha (case-insensitive, trim):
 *   Nome Completo, CPF, Tel. Principal, Tel. Secundario,
 *   Endereco, E-mail, No Parcela, Vencimento,
 *   Valor Parcela, No Contrato, Produto, Observacoes
 *
 * Lógica:
 *   - CPF duplicado → reaproveita devedor existente, adiciona nova dívida
 *   - Parcelas do mesmo CPF agrupadas no mesmo caso
 *   - Retorna { imported, errors, skipped, error_report_url? }
 */

import { guardedHandler, adminClient, okResponse, errorResponse, corsHeaders } from "../_shared/guardrails.ts";
// @deno-types="npm:@types/node"
import * as XLSX from "npm:xlsx@0.18.5";

// ── Coluna → campo interno ──────────────────────────────────────
const COL_MAP: Record<string, string> = {
  "nome completo":     "name",
  "cpf":               "cpf",
  "tel. principal":    "phone_primary",
  "tel. secundario":   "phone_secondary",
  "tel. secundário":   "phone_secondary",
  "endereco":          "address",
  "endereço":          "address",
  "e-mail":            "email",
  "email":             "email",
  "no parcela":        "installment_number",
  "nº parcela":        "installment_number",
  "vencimento":        "due_date",
  "valor parcela":     "installment_value",
  "no contrato":       "contract_number",
  "nº contrato":       "contract_number",
  "produto":           "product",
  "observacoes":       "notes",
  "observações":       "notes",
};

// ── Helpers ─────────────────────────────────────────────────────

function normalizeCpf(raw: string | number | undefined | null): string | null {
  if (raw === null || raw === undefined) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length !== 11) return null;
  // Rejeita CPFs com todos os dígitos iguais
  if (/^(\d)\1{10}$/.test(digits)) return null;
  return digits;
}

function normalizePhone(raw: string | number | undefined | null): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length < 8) return null;
  const withCountry = digits.startsWith("55") ? digits : "55" + digits;
  return "+" + withCountry;
}

function normalizeDate(raw: string | number | undefined | null): string | null {
  if (!raw) return null;
  // Excel serial number
  if (typeof raw === "number") {
    const d = XLSX.SSF.parse_date_code(raw);
    if (d) return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  const s = String(raw).trim();
  // dd/mm/yyyy
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (br) {
    const [, d, m, y] = br;
    const year = y.length === 2 ? "20" + y : y;
    return `${year}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  // yyyy-mm-dd
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return null;
}

function normalizeValue(raw: string | number | undefined | null): number {
  if (!raw) return 0;
  if (typeof raw === "number") return raw;
  return parseFloat(String(raw).replace(/\./g, "").replace(",", ".")) || 0;
}

// ── Mapear cabeçalhos da planilha ────────────────────────────────
function buildHeaderMap(headers: string[]): Record<number, string> {
  const map: Record<number, string> = {};
  headers.forEach((h, idx) => {
    const normalized = (h || "").toString().trim().toLowerCase();
    const field = COL_MAP[normalized];
    if (field) map[idx] = field;
  });
  return map;
}

// ── Parsear linhas em objetos ────────────────────────────────────
function parseRows(sheet: any): Array<Record<string, any>> {
  const json: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null });
  if (json.length < 2) return [];

  const rawHeaders = (json[0] as any[]).map(h => (h ?? "").toString());
  const headerMap = buildHeaderMap(rawHeaders);

  return json.slice(1).map(row => {
    const obj: Record<string, any> = {};
    (row as any[]).forEach((cell, idx) => {
      const field = headerMap[idx];
      if (field) obj[field] = cell;
    });
    return obj;
  });
}

// ════════════════════════════════════════════════════════════════
// MAIN HANDLER
// ════════════════════════════════════════════════════════════════

Deno.serve(guardedHandler("import-debtors-spreadsheet", async (req) => {
  const contentType = req.headers.get("content-type") || "";

  if (!contentType.includes("multipart/form-data")) {
    return errorResponse("Content-Type deve ser multipart/form-data", 400);
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return errorResponse("Falha ao parsear form-data", 400);
  }

  const store_id  = formData.get("store_id") as string | null;
  const tenant_id = formData.get("tenant_id") as string | null;
  const fileEntry = formData.get("file");

  if (!tenant_id) return errorResponse("tenant_id obrigatório", 400);
  if (!store_id)  return errorResponse("store_id obrigatório", 400);
  if (!fileEntry || typeof fileEntry === "string") return errorResponse("arquivo .xlsx obrigatório", 400);

  const sb = adminClient();

  // ── Validar loja ──
  const { data: store, error: storeErr } = await sb
    .from("stores")
    .select("id, name, fantasy_name, cnpj")
    .eq("id", store_id)
    .eq("tenant_id", tenant_id)
    .eq("active", true)
    .maybeSingle();

  if (storeErr || !store) return errorResponse("Loja não encontrada ou inativa", 404);

  // ── Ler Excel ──
  const buffer = await (fileEntry as File).arrayBuffer();
  const workbook = XLSX.read(new Uint8Array(buffer), { type: "array", cellDates: false });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = parseRows(sheet);

  if (rows.length === 0) return errorResponse("Planilha sem dados ou cabeçalhos não reconhecidos", 422);

  // ── Buscar portfolio padrão do tenant (usado como FK obrigatória) ──
  const { data: portfolio } = await sb
    .from("portfolios")
    .select("id")
    .eq("tenant_id", tenant_id)
    .limit(1)
    .maybeSingle();

  const portfolio_id = portfolio?.id || null;

  // ── Processar linhas ──────────────────────────────────────────
  let imported = 0;
  let skipped  = 0;
  const errors: Array<{ row: number; cpf: string; reason: string }> = [];

  // Cache CPF → case_id para agrupar parcelas do mesmo devedor no mesmo caso
  const cpfCaseCache: Map<string, string> = new Map();
  // Cache CPF → debtor_id
  const cpfDebtorCache: Map<string, string> = new Map();

  for (let i = 0; i < rows.length; i++) {
    const lineNumber = i + 2; // linha 1 = header
    const row = rows[i];

    // ── Validação: CPF ──
    const rawCpf = row.cpf ?? "";
    const cpf = normalizeCpf(rawCpf);
    if (!cpf) {
      errors.push({ row: lineNumber, cpf: String(rawCpf), reason: "CPF inválido ou ausente" });
      skipped++;
      continue;
    }

    // ── Validação: nome ──
    const name = (row.name ?? "").toString().trim();
    if (!name) {
      errors.push({ row: lineNumber, cpf, reason: "Nome obrigatório" });
      skipped++;
      continue;
    }

    // ── Validação: valor e data ──
    const installmentValue = normalizeValue(row.installment_value);
    if (installmentValue <= 0) {
      errors.push({ row: lineNumber, cpf, reason: "Valor da parcela deve ser > 0" });
      skipped++;
      continue;
    }

    const dueDate = normalizeDate(row.due_date);
    if (!dueDate) {
      errors.push({ row: lineNumber, cpf, reason: "Data de vencimento inválida" });
      skipped++;
      continue;
    }

    try {
      // ──────────────────────────────────────────────────────────
      // 1. Upsert devedor
      // ──────────────────────────────────────────────────────────
      let debtor_id = cpfDebtorCache.get(cpf);

      if (!debtor_id) {
        // Verifica se já existe
        const { data: existing } = await sb
          .from("debtors")
          .select("id")
          .eq("tenant_id", tenant_id)
          .eq("document_number", cpf)
          .maybeSingle();

        if (existing?.id) {
          debtor_id = existing.id;
          // Atualiza telefone/email se fornecidos e estavam vazios
          const updates: Record<string, any> = { store_id };
          const phone1 = normalizePhone(row.phone_primary);
          const phone2 = normalizePhone(row.phone_secondary);
          const email  = (row.email ?? "").toString().trim() || null;
          if (phone1) updates.phone_primary   = phone1;
          if (phone2) updates.phone_secondary = phone2;
          if (email)  updates.email           = email;
          const addrParts = (row.address ?? "").toString().trim();
          if (addrParts) updates.address_street = addrParts;
          await sb.from("debtors").update(updates).eq("id", debtor_id);
        } else {
          // Cria novo devedor
          const addrRaw = (row.address ?? "").toString().trim();
          const { data: newDebtor, error: debtorErr } = await sb
            .from("debtors")
            .insert({
              tenant_id,
              store_id,
              name,
              document_type: "cpf",
              document_number: cpf,
              phone_primary:   normalizePhone(row.phone_primary),
              phone_secondary: normalizePhone(row.phone_secondary),
              email:           (row.email ?? "").toString().trim() || null,
              address_street:  addrRaw || null,
              notes:           (row.notes ?? "").toString().trim() || null,
            })
            .select("id")
            .single();

          if (debtorErr || !newDebtor) throw new Error(`Erro ao criar devedor: ${debtorErr?.message}`);
          debtor_id = newDebtor.id;
        }

        cpfDebtorCache.set(cpf, debtor_id);
      }

      // ──────────────────────────────────────────────────────────
      // 2. Upsert caso (um por CPF+loja)
      // ──────────────────────────────────────────────────────────
      const cacheKey = `${cpf}:${store_id}`;
      let case_id = cpfCaseCache.get(cacheKey);

      if (!case_id) {
        // Procura caso ativo existente para este devedor
        const { data: existingCase } = await sb
          .from("collection_cases")
          .select("id, total_debt, debts_count")
          .eq("tenant_id", tenant_id)
          .eq("debtor_id", debtor_id)
          .eq("store_id", store_id)
          .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (existingCase?.id) {
          case_id = existingCase.id;
        } else {
          const { data: newCase, error: caseErr } = await sb
            .from("collection_cases")
            .insert({
              tenant_id,
              debtor_id,
              store_id,
              portfolio_id,
              stage: "novo",
              assigned_type: "ai",
              priority: "media",
              total_debt: 0,
              debts_count: 0,
            })
            .select("id")
            .single();

          if (caseErr || !newCase) throw new Error(`Erro ao criar caso: ${caseErr?.message}`);
          case_id = newCase.id;
        }

        cpfCaseCache.set(cacheKey, case_id);
      }

      // ──────────────────────────────────────────────────────────
      // 3. Criar dívida (parcela)
      // ──────────────────────────────────────────────────────────
      const externalRef = [
        row.contract_number ? `Contrato ${row.contract_number}` : null,
        row.installment_number ? `Parcela ${row.installment_number}` : null,
      ].filter(Boolean).join(" / ") || null;

      const { error: debtErr } = await sb.from("debts").insert({
        tenant_id,
        debtor_id,
        portfolio_id,
        external_reference: externalRef,
        creditor_name:      store.fantasy_name || store.name,
        creditor_document:  store.cnpj,
        original_amount:    installmentValue,
        total_amount:       installmentValue,
        due_date:           dueDate,
        status:             "aberta",
        metadata: {
          store_id,
          product:             (row.product ?? "").toString().trim() || null,
          contract_number:     row.contract_number ?? null,
          installment_number:  row.installment_number ?? null,
          notes:               (row.notes ?? "").toString().trim() || null,
          imported_from:       "import-debtors-spreadsheet",
        },
      });

      if (debtErr) throw new Error(`Erro ao criar dívida: ${debtErr.message}`);

      // ──────────────────────────────────────────────────────────
      // 4. Atualizar totais do caso
      // ──────────────────────────────────────────────────────────
      await sb.rpc("recalc_case_totals" as any, { p_case_id: case_id }).maybeSingle()
        .catch(() => {
          // Fallback manual se a RPC não existir
          return sb
            .from("collection_cases")
            .update({
              total_debt: sb.rpc("get_case_total_debt" as any, { p_case_id: case_id }) as any,
            })
            .eq("id", case_id);
        });

      // Update manual via agregação simples
      const { data: totals } = await sb
        .from("debts")
        .select("total_amount")
        .eq("tenant_id", tenant_id)
        .eq("debtor_id", debtor_id)
        .eq("status", "aberta");

      const totalDebt  = (totals || []).reduce((s, d) => s + (d.total_amount || 0), 0);
      const debtsCount = (totals || []).length;

      await sb.from("collection_cases").update({
        total_debt:  totalDebt,
        debts_count: debtsCount,
      }).eq("id", case_id);

      imported++;
    } catch (err) {
      console.error(`Row ${lineNumber} error:`, err);
      errors.push({
        row: lineNumber,
        cpf,
        reason: err instanceof Error ? err.message : String(err),
      });
      skipped++;
    }
  }

  // ── Salvar relatório de erros no Storage (se houver) ──────────
  let errorReportUrl: string | null = null;

  if (errors.length > 0) {
    const csvLines = ["Linha,CPF,Motivo", ...errors.map(e => `${e.row},${e.cpf},"${e.reason}"`)];
    const csvContent = csvLines.join("\n");
    const encoder = new TextEncoder();
    const filePath = `${tenant_id}/import-errors-${Date.now()}.csv`;

    const { error: uploadErr } = await sb.storage
      .from("import-reports")
      .upload(filePath, encoder.encode(csvContent), { contentType: "text/csv", upsert: true });

    if (!uploadErr) {
      const { data: urlData } = sb.storage.from("import-reports").getPublicUrl(filePath);
      errorReportUrl = urlData?.publicUrl || null;
    }
  }

  // ── Log de auditoria ──────────────────────────────────────────
  await sb.from("audit_logs").insert({
    tenant_id,
    entity_type:        "import",
    entity_id:          store_id,
    action:             "import.spreadsheet",
    action_description: `Importação por planilha: ${imported} importados, ${skipped} ignorados, ${errors.length} erros. Loja: ${store.name}`,
    actor_type:         "system",
    source:             "import-debtors-spreadsheet",
    criticality:        "low",
    new_values: { imported, skipped, errors: errors.length, store_id, rows: rows.length },
  }).then(() => {}).catch(() => {});

  return okResponse({
    imported,
    skipped,
    errors: errors.slice(0, 100),      // limita a 100 erros na resposta
    total_rows:       rows.length,
    error_report_url: errorReportUrl,
  });
}));
