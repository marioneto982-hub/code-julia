import { validateCNPJ } from "@/lib/import-utils";
import { stripCnpjDigits } from "@/lib/cnpj-format";

function onlyDigits(s: string): string {
  return (s || "").replace(/\D/g, "");
}

const BRAZIL_UF = new Set([
  "AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT",
  "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO",
]);

export type PortfolioDocumentFormInput = {
  name: string;
  store_name: string;
  cnpjMaskedOrDigits: string;
  address_street: string;
  address_number: string;
  address_district: string;
  city: string;
  state: string;
  address_postal_code: string;
};

/** Estrutura mínima para uso em confissão / acordo (cadastro completo do credor na carteira). */
export function validatePortfolioDocumentFields(
  data: PortfolioDocumentFormInput,
): { ok: true; cnpjDigits: string } | { ok: false; message: string } {
  if (!data.name.trim()) {
    return { ok: false, message: "Nome da carteira é obrigatório." };
  }
  if (!data.store_name.trim()) {
    return { ok: false, message: "Nome da loja / empresa é obrigatório para identificação do credor no contrato." };
  }

  const cnpjDigits = stripCnpjDigits(data.cnpjMaskedOrDigits);
  if (cnpjDigits.length !== 14) {
    return { ok: false, message: "Informe o CNPJ completo com 14 dígitos." };
  }
  if (!validateCNPJ(cnpjDigits)) {
    return { ok: false, message: "CNPJ inválido — confira os dígitos verificadores." };
  }

  if (!data.address_street.trim()) {
    return { ok: false, message: "Informe o logradouro (endereço) da loja / credor." };
  }
  if (!data.address_number.trim()) {
    return { ok: false, message: "Informe o número do endereço do credor." };
  }
  if (!data.address_district.trim()) {
    return { ok: false, message: "Informe o bairro do credor." };
  }
  if (!data.city.trim()) {
    return { ok: false, message: "Informe a cidade do credor." };
  }
  const uf = data.state.trim().toUpperCase();
  if (uf.length !== 2 || !BRAZIL_UF.has(uf)) {
    return { ok: false, message: "Informe a UF válida do credor (2 letras, ex.: SP)." };
  }
  const cepDigits = onlyDigits(data.address_postal_code);
  if (cepDigits.length !== 8) {
    return { ok: false, message: "Informe o CEP com 8 dígitos." };
  }

  return { ok: true, cnpjDigits };
}
