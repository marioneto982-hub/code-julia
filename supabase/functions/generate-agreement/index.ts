import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

type GenerateAgreementPayload = {
  case_id: string;
  tenant_id: string;
  dados_acordo: {
    valor_total: number;
    num_parcelas: number;
    valor_parcela: number;
    data_primeiro_vencimento: string;
  };
};

type DebtorRow = {
  id: string;
  name: string;
  document_number: string | null;
  address_street: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
};

type TenantRow = {
  id: string;
  nome_empresa: string;
  cnpj: string | null;
};

type CollectionCaseRow = {
  id: string;
  debtor_id: string;
  tenant_id: string;
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function formatDate(date: string) {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("pt-BR");
}

function onlyDigits(value: string | null | undefined) {
  return (value ?? "").replace(/\D/g, "");
}

function buildAddress(debtor: DebtorRow) {
  const parts = [
    debtor.address_street,
    debtor.address_city,
    debtor.address_state,
    debtor.address_zip,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" - ") : "Endereco nao informado";
}

function buildAgreementTemplate(params: {
  debtor: DebtorRow;
  tenant: TenantRow;
  agreement: GenerateAgreementPayload["dados_acordo"];
}) {
  const { debtor, tenant, agreement } = params;
  return `
CONFISSAO DE DIVIDA

CREDORA: ${tenant.nome_empresa}, CNPJ: ${tenant.cnpj ?? "nao informado"}.

DEVEDOR(A): ${debtor.name}, CPF: ${debtor.document_number ?? "nao informado"}, residente em ${buildAddress(debtor)}.

1. O(A) DEVEDOR(A) reconhece ser devedor(a) de ${formatCurrency(agreement.valor_total)}.

2. Pagamento em ${agreement.num_parcelas} parcela(s) de ${formatCurrency(agreement.valor_parcela)} cada.

3. Vencimento da primeira parcela: ${formatDate(agreement.data_primeiro_vencimento)}.

4. Inadimplemento enseja vencimento antecipado das demais parcelas.

Data de geracao: ${new Date().toLocaleString("pt-BR")}
`.trim();
}

serve(async (req) => {
  try {
    if (req.method !== "POST") return errorResponse("Metodo nao permitido.", 200);

    try {
      const body = (await req.json()) as GenerateAgreementPayload;

      if (
        !body?.case_id || !body?.tenant_id || !body?.dados_acordo ||
        !body.dados_acordo.valor_total || !body.dados_acordo.num_parcelas ||
        !body.dados_acordo.valor_parcela || !body.dados_acordo.data_primeiro_vencimento
      ) {
        return errorResponse("Payload invalido.", 200);
      }

      const supabase = adminClient();

      const { data: caseRow, error: caseError } = await supabase
        .from("collection_cases")
        .select("id, debtor_id, tenant_id")
        .eq("id", body.case_id)
        .eq("tenant_id", body.tenant_id)
        .maybeSingle<CollectionCaseRow>();

      if (caseError) throw new Error(`Erro ao buscar case: ${caseError.message}`);
      if (!caseRow) return errorResponse("Case nao encontrado.", 200);

      const { data: debtor, error: debtorError } = await supabase
        .from("debtors")
        .select("id, name, document_number, address_street, address_city, address_state, address_zip")
        .eq("id", caseRow.debtor_id)
        .maybeSingle<DebtorRow>();

      if (debtorError) throw new Error(`Erro ao buscar devedor: ${debtorError.message}`);
      if (!debtor) return errorResponse("Devedor nao encontrado.", 200);

      const { data: tenant, error: tenantError } = await supabase
        .from("tenants")
        .select("id, nome_empresa, cnpj")
        .eq("id", body.tenant_id)
        .maybeSingle<TenantRow>();

      if (tenantError) throw new Error(`Erro ao buscar tenant: ${tenantError.message}`);
      if (!tenant) return errorResponse("Tenant nao encontrado.", 200);

      const template = buildAgreementTemplate({ debtor, tenant, agreement: body.dados_acordo });

      const dadosPreenchidos = {
        case_id: body.case_id,
        tenant_id: body.tenant_id,
        devedor_id: debtor.id,
        devedor_nome: debtor.name,
        devedor_cpf: onlyDigits(debtor.document_number),
        devedor_endereco: buildAddress(debtor),
        credora_nome_empresa: tenant.nome_empresa,
        credora_cnpj: onlyDigits(tenant.cnpj),
        valor_total: body.dados_acordo.valor_total,
        num_parcelas: body.dados_acordo.num_parcelas,
        valor_parcela: body.dados_acordo.valor_parcela,
        data_primeiro_vencimento: body.dados_acordo.data_primeiro_vencimento,
        contrato_texto: template,
        gerado_em: new Date().toISOString(),
      };

      const { data: insertedAgreement, error: insertError } = await supabase
        .from("signed_agreements")
        .insert({
          caso_id: body.case_id,
          tenant_id: body.tenant_id,
          devedor_id: debtor.id,
          status: "aguardando_revisao",
          dados_preenchidos: dadosPreenchidos,
        })
        .select("id")
        .single();

      if (insertError) throw new Error(`Erro ao inserir contrato: ${insertError.message}`);

      return okResponse({ ok: true, agreement_id: insertedAgreement.id });

    } catch (error) {
      console.error("[generate-agreement] internal error:", error);
      return errorResponse(
        error instanceof Error ? error.message : "Erro interno ao gerar contrato.", 200
      );
    }
  } catch (error) {
    console.error("[generate-agreement] outer error:", error);
    return new Response(
      JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "Erro inesperado." }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }
});
