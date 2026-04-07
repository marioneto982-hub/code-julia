/**
 * RECUPERACRM — Política Comercial Centralizada
 *
 * Fonte única de verdade para regras de negociação.
 * Importado por: ai-agent, generate-agreement.
 */

// ── Constantes ──

export const DEAL_POLICY = {
  /** Valor mínimo do acordo como fração do principal (135%) */
  MIN_TOTAL_PCT: 1.35,
  /** Entrada mínima como fração do valor acordado (10%) */
  MIN_ENTRADA_PCT: 0.10,
  /** Hold máximo em dias (devedor pede prazo para pensar) */
  HOLD_MAX_DAYS: 5,
  /** Faixas de parcelamento: até R$1000 → 9x, até R$2500 → 15x, acima → 18x */
  INSTALLMENT_TIERS: [
    { upTo: 1000, max: 9 },
    { upTo: 2500, max: 15 },
  ] as readonly { upTo: number; max: number }[],
  INSTALLMENT_DEFAULT_MAX: 18,
} as const;

// ── Helpers ──

export function getMaxParcelas(valorComJuros: number): number {
  if (valorComJuros <= 2000) return 10;
  return 15;
}

// ── Escada de negociação ──

export interface OfferStep {
  valor: number;
  entrada: number;
  parcelas: number;
  valorParcela: number;
}

export function buildOffer(
  offerIndex: number,
  discountIndex: number,
  totalWithInterest: number,
  originalAmount: number,
  reducedEntry = false,
): OfferStep {
  const juros = totalWithInterest - originalAmount;

  // Escada de desconto: 0=cheio, 1=80% juros, 2=60% juros, 3=35% juros
  const DISCOUNT_TIERS = [1.0, 0.80, 0.60, 0.35];
  const discountPct = DISCOUNT_TIERS[Math.min(discountIndex, 3)] ?? 1.0;
  const valor = Math.round((originalAmount + juros * discountPct) * 100) / 100;

  // Escada de parcelas: 0=5x, 1=10x, 2=15x (só dívida > R$2000)
  const PARCEL_TIERS = [5, 10, 15];
  let parcIdx = Math.min(offerIndex, 2);
  if (parcIdx === 2 && valor <= 2000) parcIdx = 1;
  let parcelas = PARCEL_TIERS[parcIdx];

  // Se desconto ativo, mínimo 10x automaticamente
  if (discountIndex > 0) parcelas = Math.max(parcelas, 10);

  // Entrada: 10% padrão, 5% se cliente não tem
  const entradaPct = reducedEntry ? 0.05 : DEAL_POLICY.MIN_ENTRADA_PCT;
  const entrada = Math.round(valor * entradaPct * 100) / 100;
  const valorParcela = Math.round((valor - entrada) / parcelas * 100) / 100;

  return { valor, entrada, parcelas, valorParcela };
}

/**
 * Valida se a primeira parcela cai no próximo mês calendário.
 * - Mês atual → blocked
 * - Próximo mês → approved
 * - Além do próximo mês → requires_human_review
 */
function validateFirstDueMonth(
  dataStr: string | null | undefined,
): "approved" | "blocked" | "requires_human_review" {
  if (!dataStr) return "blocked";

  const due = new Date(dataStr);
  if (Number.isNaN(due.getTime())) return "blocked";

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth(); // 0-indexed

  const dueYear = due.getFullYear();
  const dueMonth = due.getMonth();

  // Mesmo mês e ano → blocked
  if (dueYear === currentYear && dueMonth === currentMonth) return "blocked";

  // Próximo mês calendário (com wrap dez→jan)
  const nextMonth = currentMonth === 11 ? 0 : currentMonth + 1;
  const nextYear = currentMonth === 11 ? currentYear + 1 : currentYear;
  if (dueYear === nextYear && dueMonth === nextMonth) return "approved";

  // Antes do mês atual (passado) → blocked
  if (due < now) return "blocked";

  // Além do próximo mês → requires_human_review
  return "requires_human_review";
}

// ── Validação de acordo ──

export type DealValidationStatus = "approved" | "requires_human_review" | "blocked";

export interface DealValidationResult {
  status: DealValidationStatus;
  reasons: string[];
}

export interface DealValidationParams {
  original_amount: number | null | undefined;
  total_amount: number | null | undefined;
  entrada_amount: number | null | undefined;
  num_parcelas: number | null | undefined;
  valor_parcela: number | null | undefined;
  data_primeiro_vencimento: string | null | undefined;
}

export function validateDeal(params: DealValidationParams): DealValidationResult {
  const reasons: string[] = [];
  let blocked = false;
  let needsReview = false;

  const {
    original_amount,
    total_amount,
    entrada_amount,
    num_parcelas,
    valor_parcela,
    data_primeiro_vencimento,
  } = params;

  // ── Hard blocks (dados obrigatórios) ──

  if (!original_amount || original_amount <= 0 || !Number.isFinite(original_amount)) {
    reasons.push("original_amount ausente ou inválido");
    blocked = true;
  }

  if (!total_amount || total_amount <= 0 || !Number.isFinite(total_amount)) {
    reasons.push("total_amount ausente ou inválido");
    blocked = true;
  }

  if (entrada_amount == null || entrada_amount < 0 || !Number.isFinite(entrada_amount)) {
    reasons.push("entrada_amount ausente ou inválido");
    blocked = true;
  }

  if (!num_parcelas || num_parcelas < 1 || !Number.isFinite(num_parcelas)) {
    reasons.push("num_parcelas ausente ou inválido");
    blocked = true;
  }

  if (!valor_parcela || valor_parcela <= 0 || !Number.isFinite(valor_parcela)) {
    reasons.push("valor_parcela ausente ou inválido");
    blocked = true;
  }

  // Se dados básicos faltam, não tem como validar o resto
  if (blocked) {
    return { status: "blocked", reasons };
  }

  // A partir daqui, todos os valores são números válidos
  const origAmt = original_amount!;
  const totalAmt = total_amount!;
  const entradaAmt = entrada_amount!;
  const parcelas = Math.round(num_parcelas!);
  const vlrParcela = valor_parcela!;

  // ── Incoerência matemática (tolerância máxima R$ 1,00) ──

  const expectedTotal = entradaAmt + vlrParcela * (parcelas > 1 ? parcelas - 1 : 0);
  // Se parcelas === 1, o total é a própria entrada (pagamento à vista)
  const computedTotal = parcelas === 1 ? entradaAmt : expectedTotal;
  const diff = Math.abs(computedTotal - totalAmt);

  if (diff > 1.0) {
    reasons.push(
      `Incoerência matemática: entrada (${entradaAmt}) + ${parcelas - 1}x parcela (${vlrParcela}) = ${computedTotal}, mas total informado = ${totalAmt} (diff R$ ${diff.toFixed(2)})`,
    );
    blocked = true;
  }

  if (blocked) {
    return { status: "blocked", reasons };
  }

  // ── Validação de data (próximo mês calendário) ──

  const dateResult = validateFirstDueMonth(data_primeiro_vencimento);
  if (dateResult === "blocked") {
    reasons.push("Data da primeira parcela está no mês atual ou é inválida");
    blocked = true;
  } else if (dateResult === "requires_human_review") {
    reasons.push("Data da primeira parcela está além do próximo mês calendário");
    needsReview = true;
  }

  if (blocked) {
    return { status: "blocked", reasons };
  }

  // ── Soft checks (requires_human_review) ──

  if (totalAmt < origAmt * DEAL_POLICY.MIN_TOTAL_PCT) {
    reasons.push(
      `Valor total (${totalAmt}) abaixo de ${(DEAL_POLICY.MIN_TOTAL_PCT * 100).toFixed(0)}% do principal (${origAmt} × ${DEAL_POLICY.MIN_TOTAL_PCT} = ${(origAmt * DEAL_POLICY.MIN_TOTAL_PCT).toFixed(2)})`,
    );
    needsReview = true;
  }

  if (entradaAmt < totalAmt * DEAL_POLICY.MIN_ENTRADA_PCT) {
    reasons.push(
      `Entrada (${entradaAmt}) abaixo de ${(DEAL_POLICY.MIN_ENTRADA_PCT * 100).toFixed(0)}% do total (${totalAmt} × ${DEAL_POLICY.MIN_ENTRADA_PCT} = ${(totalAmt * DEAL_POLICY.MIN_ENTRADA_PCT).toFixed(2)})`,
    );
    needsReview = true;
  }

  const maxParc = getMaxParcelas(totalAmt);
  if (parcelas > maxParc) {
    reasons.push(
      `Número de parcelas (${parcelas}) excede máximo para esta faixa (${maxParc}x para R$ ${totalAmt.toFixed(2)})`,
    );
    needsReview = true;
  }

  if (needsReview) {
    return { status: "requires_human_review", reasons };
  }

  return { status: "approved", reasons: [] };
}
