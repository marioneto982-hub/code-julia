/** CNPJ: aceita só dígitos na digitação; exibição xx.xxx.xxx/xxxx-xx. Persistência: 14 dígitos. */

const MAX_DIGITS = 14;

export function stripCnpjDigits(value: string): string {
  return (value || "").replace(/\D/g, "").slice(0, MAX_DIGITS);
}

/** Máscara em tempo real a partir apenas dos dígitos digitados. */
export function formatCnpjMaskedInput(value: string): string {
  const d = stripCnpjDigits(value);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12, 14)}`;
}

/** Valor já salvo (símbolos ou só números) → string para o input mascarado. */
export function cnpjStoredToMasked(stored: string | null | undefined): string {
  if (stored == null || stored === "") return "";
  return formatCnpjMaskedInput(stored);
}

/** Valor do input → apenas dígitos para gravar no banco. */
export function cnpjInputToStorage(maskedOrRaw: string): string {
  const d = stripCnpjDigits(maskedOrRaw);
  return d.length ? d : "";
}
