/**
 * Funções centralizadas de formatação — FONTE ÚNICA DE VERDADE
 * Substitui definições locais duplicadas em 13+ arquivos.
 */

/**
 * Formata valor numérico para moeda brasileira (R$).
 * Compatível com ambos os padrões usados no projeto:
 * - toLocaleString (case-pipeline, DebtsPage, etc.)
 * - Intl.NumberFormat (DashboardKpiCards, AgreementsPage, etc.)
 * Resultado é idêntico: "R$ 1.234,56"
 */
export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(isNaN(value) ? 0 : value);
}

/**
 * Formata telefone brasileiro para exibição: (XX) XXXXX-XXXX
 * Aceita formatos: 11999998888, 5511999998888, +5511999998888
 */
export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 10) {
    return digits.replace(/(\d{2})(\d{4})(\d{0,4})/, "($1) $2-$3");
  }
  return digits.replace(/(\d{2})(\d{5})(\d{0,4})/, "($1) $2-$3");
}

/**
 * Formata input de valor monetário durante digitação.
 * Converte "12345" → "R$ 123,45" (centavos para reais).
 * Usado em formulários de criação de dívida/débito.
 */
export function formatCurrencyInput(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  const cents = parseInt(digits, 10);
  const reais = cents / 100;
  return reais.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });
}
