/**
 * Resolução dos dados do credor para confissão / acordo.
 * Usado por generate-agreement; testado via Vitest importando este arquivo.
 */

export type PortfolioCreditorRow = {
  name?: string | null;
  store_name?: string | null;
  cnpj?: string | null;
  city?: string | null;
  state?: string | null;
  address_street?: string | null;
  address_number?: string | null;
  address_district?: string | null;
  address_postal_code?: string | null;
};

function digitsOnly(s: string): string {
  return (s || "").replace(/\D/g, "");
}

/** Formata CNPJ para o texto do documento; exige 14 dígitos para máscara completa. */
export function formatCNPJForAgreement(cnpj: string): string {
  const d = digitsOnly(cnpj);
  if (d.length !== 14) return "não informado";
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

export function formatCepDisplay(cep: string): string {
  const d = digitsOnly(cep);
  if (d.length === 8) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return (cep || "").trim();
}

/**
 * Monta o endereço do credor a partir da carteira (campos separados + cidade/UF já existentes).
 */
export function buildPortfolioCreditorAddress(p: PortfolioCreditorRow): string {
  const street = (p.address_street || "").trim();
  const num = (p.address_number || "").trim();
  const dist = (p.address_district || "").trim();
  const city = (p.city || "").trim();
  const st = (p.state || "").trim().toUpperCase();
  const cepFmt = formatCepDisplay(p.address_postal_code || "");

  const parts: string[] = [];
  const logradouro = [street, num].filter(Boolean).join(", ");
  if (logradouro) parts.push(logradouro);
  if (dist) parts.push(dist);
  const cidadeUf = [city, st].filter(Boolean).join(" - ");
  if (cidadeUf) parts.push(cidadeUf);
  if (cepFmt) parts.push(`CEP ${cepFmt}`);
  return parts.join(", ");
}

export type TenantCreditorContext = {
  name?: string | null;
  cnpj?: string | null;
  settings?: Record<string, unknown> | null;
};

/**
 * Carteira vinculada ao caso tem prioridade campo a campo; usa tenant só quando o dado da carteira não preenche.
 */
export function resolveCreditorAgreementVars(
  portfolio: PortfolioCreditorRow | null | undefined,
  tenant: TenantCreditorContext | null | undefined,
): { NOME_CREDOR: string; CNPJ_CREDOR: string; ENDERECO_CREDOR: string } {
  const settings = (tenant?.settings || {}) as Record<string, unknown>;
  const tenantAddr = String(settings.address || settings.endereco || "").trim();

  const nomeCarteira = portfolio
    ? `${portfolio.store_name || ""}`.trim() || `${portfolio.name || ""}`.trim()
    : "";
  const nomeTenant = `${tenant?.name || ""}`.trim();
  const NOME_CREDOR = nomeCarteira || nomeTenant || "não informado";

  const pCnpj = portfolio ? digitsOnly(portfolio.cnpj || "") : "";
  const tCnpj = digitsOnly(String(tenant?.cnpj || ""));
  const cnpjDigits = pCnpj.length === 14 ? pCnpj : tCnpj;
  const CNPJ_CREDOR = formatCNPJForAgreement(cnpjDigits);

  const addrPortfolio = portfolio ? buildPortfolioCreditorAddress(portfolio) : "";
  const ENDERECO_CREDOR = (portfolio && addrPortfolio.length > 0)
    ? addrPortfolio
    : (tenantAddr || "não informado");

  return { NOME_CREDOR, CNPJ_CREDOR, ENDERECO_CREDOR };
}
