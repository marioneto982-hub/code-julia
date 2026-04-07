import { guardedHandler, adminClient, okResponse, errorResponse, corsHeaders } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("api-import-cases", async (req) => {
  const supabase = adminClient();

  // Authenticate via API key
  const authHeader = req.headers.get("authorization") || "";
  const apiKey = authHeader.replace("Bearer ", "");
  if (!apiKey) {
    return errorResponse("API key required", 401);
  }

  const encoder = new TextEncoder();
  const data = encoder.encode(apiKey);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const keyHash = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");

  const { data: keyRecord, error: keyError } = await supabase
    .from("api_keys").select("*").eq("key_hash", keyHash).is("revoked_at", null).single();

  if (keyError || !keyRecord) {
    return errorResponse("Invalid or revoked API key", 401);
  }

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

  const body = await req.json();
  const { cases, options } = body;

  if (!cases || !Array.isArray(cases) || cases.length === 0) {
    return errorResponse("cases array is required and must not be empty", 400);
  }
  if (cases.length > 1000) {
    return errorResponse("Maximum 1000 cases per request", 400);
  }

  const { data: batch, error: batchError } = await supabase.from("import_batches").insert({
    tenant_id: keyRecord.company_id, file_name: `api-import-${new Date().toISOString()}`,
    total_rows: cases.length, status: "processing", imported_by: keyRecord.created_by,
    strategy: options?.duplicate_strategy || "create_new", column_mapping: {},
  }).select().single();

  if (batchError) {
    return okResponse({ ok: false, note: "internal_error_handled", error: "Failed to create import batch" });
  }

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
        .select("id, restriction_type").eq("cpf_cnpj", c.debtor.cpf_cnpj.replace(/\D/g, ""))
        .eq("active", true).eq("company_id", keyRecord.company_id);

      if (restrictions && restrictions.length > 0) {
        const hardBlock = restrictions.some((r: any) => ["deceased", "civilly_incapable", "judicial_protection"].includes(r.restriction_type));
        if (hardBlock) {
          errors.push({ index: i, external_id: c.external_id || "", error: `Blocked by restriction: ${restrictions[0].restriction_type}` });
          errorCount++;
          continue;
        }
      }

      await supabase.from("import_rows").insert({
        batch_id: batch.id, tenant_id: keyRecord.company_id, row_number: i + 1, raw_data: c, status: "valid",
      });
      successCount++;
    } catch (err) {
      errors.push({ index: i, external_id: c.external_id || "", error: String(err) });
      errorCount++;
    }
  }

  await supabase.from("import_batches").update({
    status: errorCount === cases.length ? "failed" : "completed",
    valid_rows: successCount, invalid_rows: errorCount, processed_at: new Date().toISOString(),
  }).eq("id", batch.id);

  await supabase.from("audit_logs").insert({
    tenant_id: keyRecord.company_id, entity_type: "import_batch", entity_id: batch.id,
    action: "api.import",
    action_description: `API import: ${successCount} success, ${errorCount} errors out of ${cases.length} cases`,
    actor_type: "api_key", source: "api", criticality: "medium",
  });

  return new Response(JSON.stringify({
    import_batch_id: batch.id,
    status: errorCount === cases.length ? "failed" : "completed",
    total: cases.length, success: successCount, errors: errorCount, error_details: errors.slice(0, 50),
  }), {
    status: 202,
    headers: { ...corsHeaders, "Content-Type": "application/json", "API-Version": "1.0.0" },
  });
}));
