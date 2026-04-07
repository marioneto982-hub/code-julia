import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface BankRecord {
  bank_reference: string;
  paid_value: number;
  paid_date: string;
  raw_data: Record<string, unknown>;
}

function parseCNAB240(content: string): BankRecord[] {
  const lines = content.split("\n");
  const records: BankRecord[] = [];
  for (const line of lines) {
    if (line.length < 240) continue;
    const segmentType = line.substring(13, 14);
    if (segmentType !== "T") continue;
    const nossoNumero = line.substring(37, 57).trim();
    const valorPago = parseInt(line.substring(77, 92).trim() || "0") / 100;
    const dataCredito = line.substring(145, 153).trim();
    const year = dataCredito.substring(4, 8);
    const month = dataCredito.substring(2, 4);
    const day = dataCredito.substring(0, 2);
    records.push({ bank_reference: nossoNumero, paid_value: valorPago, paid_date: `${year}-${month}-${day}`, raw_data: { segment: "T", raw_line: line.substring(0, 100) } });
  }
  return records;
}

function parseCNAB400(content: string): BankRecord[] {
  const lines = content.split("\n");
  const records: BankRecord[] = [];
  for (const line of lines) {
    if (line.length < 400) continue;
    if (line.substring(0, 1) !== "1") continue;
    const nossoNumero = line.substring(62, 73).trim();
    const valorPago = parseInt(line.substring(253, 266).trim() || "0") / 100;
    const dataCredito = line.substring(295, 301).trim();
    const day = dataCredito.substring(0, 2);
    const month = dataCredito.substring(2, 4);
    const year = "20" + dataCredito.substring(4, 6);
    records.push({ bank_reference: nossoNumero, paid_value: valorPago, paid_date: `${year}-${month}-${day}`, raw_data: { tipo_registro: "1", raw_line: line.substring(0, 100) } });
  }
  return records;
}

function parseCSV(content: string): BankRecord[] {
  const lines = content.split("\n").filter(l => l.trim());
  if (lines.length < 2) return [];
  const records: BankRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(";");
    if (cols.length < 3) continue;
    records.push({ bank_reference: cols[0]?.trim() || "", paid_value: parseFloat(cols[1]?.replace(",", ".") || "0"), paid_date: cols[2]?.trim() || "", raw_data: { row: i, columns: cols } });
  }
  return records;
}

Deno.serve(guardedHandler("parse-bank-file", async (req) => {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return errorResponse("Unauthorized", 401);

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: claimsErr } = await userClient.auth.getClaims(token);
  if (claimsErr || !claimsData?.claims) return errorResponse("Unauthorized", 401);
  const userId = claimsData.claims.sub;

  const { file_content, file_type, file_name, company_id } = await req.json();
  if (!file_content || !file_type || !company_id) return errorResponse("Missing fields", 400);

  let records: BankRecord[];
  switch (file_type) {
    case "cnab240": records = parseCNAB240(file_content); break;
    case "cnab400": records = parseCNAB400(file_content); break;
    case "csv_custom": records = parseCSV(file_content); break;
    default: return errorResponse("Unsupported file type", 400);
  }

  const supabase = adminClient();
  const totalValue = records.reduce((s, r) => s + r.paid_value, 0);

  const { data: batch, error: batchErr } = await supabase.from("bank_reconciliation_batches").insert({
    company_id, bank_file_name: file_name || "uploaded_file", bank_file_type: file_type,
    total_records: records.length, total_value: totalValue, processed_by: userId,
  }).select("id").single();
  if (batchErr) throw batchErr;

  let matched = 0, unmatched = 0, divergent = 0, autoConfirmed = 0;

  for (const record of records) {
    const { data: boleto } = await supabase.from("boletos")
      .select("id, value, status").eq("bank_reference", record.bank_reference).maybeSingle();

    let matchStatus: string;
    let systemExpectedValue: number | null = null;
    let valueDifference: number | null = null;
    let resolution: string | null = null;

    if (boleto) {
      systemExpectedValue = boleto.value;
      valueDifference = Math.round((record.paid_value - boleto.value) * 100) / 100;
      if (Math.abs(valueDifference) <= 0.01) {
        matchStatus = "matched"; resolution = "auto_confirmed"; matched++; autoConfirmed++;
        await supabase.from("boletos").update({
          status: "paid", paid_at: new Date().toISOString(),
          paid_value: record.paid_value, updated_at: new Date().toISOString(),
        }).eq("id", boleto.id);
      } else { matchStatus = "divergent_value"; divergent++; }
    } else { matchStatus = "unmatched"; unmatched++; }

    await supabase.from("bank_reconciliation_items").insert({
      batch_id: batch.id, bank_reference: record.bank_reference,
      bank_paid_value: record.paid_value, bank_paid_date: record.paid_date,
      bank_raw_data: record.raw_data, boleto_id: boleto?.id || null,
      match_status: matchStatus, system_expected_value: systemExpectedValue,
      value_difference: valueDifference, resolution,
    });
  }

  await supabase.from("bank_reconciliation_batches").update({
    matched_count: matched, unmatched_count: unmatched, divergent_count: divergent,
    auto_confirmed_count: autoConfirmed,
    status: (unmatched > 0 || divergent > 0) ? "requires_review" : "completed",
    processed_at: new Date().toISOString(),
  }).eq("id", batch.id);

  return okResponse({ batch_id: batch.id, total_records: records.length, matched, unmatched, divergent, auto_confirmed: autoConfirmed });
}));
