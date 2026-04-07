/**
 * Hard guards pós-geração da Júlia — lógica pura compartilhada (edge + testes Vitest).
 * Manter alinhado com a ordem de aplicação em ai-agent.
 */

export interface HardGuardViolation {
  rule: string;
  description: string;
  action: "replaced" | "stripped" | "logged";
  original_fragment?: string;
}

function formatBRL(value: number): string {
  return `R$ ${value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const DOCUMENT_PHOTO_REGEX =
  /envie?\s*(uma?\s*)?(foto|imagem|c[oó]pia|scan|frente|verso)\s*(d[eo])?\s*(RG|CNH|documento|CPF|identidade|comprovante)/i;
const CPF_REQUEST_REGEX = /(confirma|informe?|diga|mande?|envie?)\s*(o\s*)?(seu\s*)?(CPF|documento|identidade)/i;
const FABRICATED_URL_REGEX =
  /https?:\/\/(?!.*(?:supabase\.co|zapsign\.com\.br|asaas\.com|api\.z-api\.io))[^\s]+/i;
export const JA_PAGUEI_REGEX =
  /j[aá]\s*(paguei|quitei|acertei|pago|paga)|pagamento\s*(j[aá]|feito)|paguei\s*ess[ae]/i;

export function applyHardGuards(ctx: {
  response: string;
  intent: string;
  phase: number;
  cpfConfirmed: boolean;
  inboundMessage: string;
  valorComJuros?: number;
}): { response: string; violations: HardGuardViolation[]; blocked: boolean } {
  let response = ctx.response;
  const violations: HardGuardViolation[] = [];
  let blocked = false;

  if (DOCUMENT_PHOTO_REGEX.test(response)) {
    const match = response.match(DOCUMENT_PHOTO_REGEX);
    response = response.replace(/[^.!?\n]*(?:foto|imagem|cópia|copia|scan|frente|verso)[^.!?\n]*[.!?\n]?/gi, "").trim();
    if (!response) response = "Certo, vamos continuar.";
    violations.push({
      rule: "GUARD_1_DOCUMENT_PHOTO",
      description: "Tentou pedir foto de documento",
      action: "replaced",
      original_fragment: match?.[0],
    });
  }

  if (ctx.cpfConfirmed && CPF_REQUEST_REGEX.test(response)) {
    response = response.replace(
      /[^.!?\n]*(?:confirma|informe|diga|mande|envie)[^.!?\n]*(?:CPF|documento|identidade)[^.!?\n]*[.!?\n]?/gi,
      "",
    ).trim();
    if (!response) response = "Certo, vamos dar continuidade.";
    violations.push({
      rule: "GUARD_2_CPF_REASK",
      description: "Pediu CPF novamente após confirmação",
      action: "stripped",
    });
  }

  if (ctx.intent === "debt_denial" && JA_PAGUEI_REGEX.test(ctx.inboundMessage)) {
    response =
      "Entendi sua informação. Vou verificar no sistema e retorno em breve. Caso tenha o comprovante de pagamento, pode nos enviar para agilizar a análise.";
    violations.push({
      rule: "GUARD_3_JA_PAGUEI_BLOCK",
      description: "Resposta inteira substituída por texto fixo durante 'já paguei'",
      action: "replaced",
    });
  }

  if (FABRICATED_URL_REGEX.test(response)) {
    const match = response.match(FABRICATED_URL_REGEX);
    response = response.replace(FABRICATED_URL_REGEX, "[link será enviado em seguida]");
    violations.push({
      rule: "GUARD_6_FABRICATED_URL",
      description: "URL fabricada detectada e removida",
      action: "replaced",
      original_fragment: match?.[0],
    });
  }

  if (ctx.valorComJuros && ctx.valorComJuros > 0) {
    const correctFormatted = formatBRL(ctx.valorComJuros);
    const valueMatches = [...response.matchAll(/R\$\s*([\d.,]+)/g)];
    for (const m of valueMatches) {
      const val = parseFloat(m[1].replace(/\./g, "").replace(",", "."));
      if (!isNaN(val) && val > ctx.valorComJuros * 1.1) {
        response = response.replace(m[0], correctFormatted);
        blocked = true;
        violations.push({
          rule: "GUARD_8_INFLATED_VALUE",
          description: `Valor ${m[0]} (${val.toFixed(2)}) excede 110% do correto (${ctx.valorComJuros.toFixed(2)}). Substituído por ${correctFormatted}`,
          action: "replaced",
          original_fragment: m[0],
        });
      }
    }
  }

  return { response, violations, blocked };
}
