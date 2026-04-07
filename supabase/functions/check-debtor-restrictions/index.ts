import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

Deno.serve(guardedHandler("check-debtor-restrictions", async (req) => {
  const { cpf_cnpj, company_id } = await req.json();

  if (!cpf_cnpj || !company_id) {
    return errorResponse("cpf_cnpj and company_id are required", 400);
  }

  const supabase = adminClient();
  const today = new Date().toISOString().split("T")[0];

  const { data: restrictions, error } = await supabase
    .from("debtor_restrictions")
    .select("id, restriction_type, reason, legal_reference, source, valid_from, valid_until, verified")
    .eq("cpf_cnpj", cpf_cnpj).eq("company_id", company_id).eq("active", true)
    .or(`valid_until.is.null,valid_until.gte.${today}`);

  if (error) throw error;

  const hasRestrictions = (restrictions || []).length > 0;
  const hardBlock = ["deceased", "civilly_incapable", "judicial_protection", "minor", "bankruptcy_protection"];
  const softBlock = ["do_not_contact", "opted_out_all_channels", "legal_dispute_active"];

  const blockLevel = hasRestrictions
    ? (restrictions || []).some(r => hardBlock.includes(r.restriction_type))
      ? "hard_block"
      : (restrictions || []).some(r => softBlock.includes(r.restriction_type))
        ? "soft_block"
        : "warning"
    : "none";

  return okResponse({ has_restrictions: hasRestrictions, block_level: blockLevel, restrictions: restrictions || [] });
}));
