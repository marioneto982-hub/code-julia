/**
 * Testes dos Hard Guards da Julia IA
 *
 * Importa diretamente dos helpers extraídos em src/lib/julia-hard-guards.ts.
 * Cobre disparo correto, falsos positivos e orquestração.
 */
import {
  guardDocumentPhoto,
  guardCpfReask,
  guardJaPaguei,
  guardPrematureProposal,
  guardSensitiveLeak,
  guardFabricatedUrl,
  guardPrematureClosure,
  guardInflatedValue,
  applyHardGuards,
} from "@/lib/julia-hard-guards";

// ═══════════════════════════════════════════
// Guard 1 — DOCUMENT_PHOTO
// ═══════════════════════════════════════════

describe("guardDocumentPhoto", () => {
  it("strips photo request from response", () => {
    const r = guardDocumentPhoto("Ok, envie uma foto do RG para continuarmos.");
    expect(r.violation).not.toBeNull();
    expect(r.violation!.rule).toBe("GUARD_1_DOCUMENT_PHOTO");
    expect(r.violation!.action).toBe("replaced");
    expect(r.response).not.toMatch(/foto/i);
  });

  it("catches 'envie uma cópia do documento'", () => {
    const r = guardDocumentPhoto("Envie uma cópia do documento por favor.");
    expect(r.violation).not.toBeNull();
  });

  it("does NOT trigger on normal text", () => {
    const r = guardDocumentPhoto("Boa tarde, como posso ajudar?");
    expect(r.violation).toBeNull();
    expect(r.response).toBe("Boa tarde, como posso ajudar?");
  });
});

// ═══════════════════════════════════════════
// Guard 2 — CPF_REASK
// ═══════════════════════════════════════════

describe("guardCpfReask", () => {
  it("strips CPF request when already confirmed", () => {
    const r = guardCpfReask("Por favor, confirma o seu CPF para eu prosseguir.", true);
    expect(r.violation).not.toBeNull();
    expect(r.violation!.rule).toBe("GUARD_2_CPF_REASK");
    expect(r.violation!.action).toBe("stripped");
  });

  it("does NOT trigger when CPF not yet confirmed", () => {
    const r = guardCpfReask("Pode confirmar o seu CPF?", false);
    expect(r.violation).toBeNull();
  });
});

// ═══════════════════════════════════════════
// Guard 3 — JA_PAGUEI_BLOCK
// ═══════════════════════════════════════════

describe("guardJaPaguei", () => {
  it("replaces entire response on 'já paguei' + debt_denial", () => {
    const r = guardJaPaguei("Vamos negociar parcelas.", "debt_denial", "já paguei essa dívida");
    expect(r.violation).not.toBeNull();
    expect(r.violation!.rule).toBe("GUARD_3_JA_PAGUEI_BLOCK");
    expect(r.violation!.action).toBe("replaced");
    expect(r.response).toContain("comprovante de pagamento");
  });

  it("does NOT trigger on different intent", () => {
    const r = guardJaPaguei("Que bom!", "payment_intent_high", "já paguei");
    expect(r.violation).toBeNull();
  });

  it("does NOT trigger without 'já paguei' in inbound", () => {
    const r = guardJaPaguei("Ok.", "debt_denial", "não tenho dinheiro");
    expect(r.violation).toBeNull();
  });
});

// ═══════════════════════════════════════════
// Guard 4 — PREMATURE_PROPOSAL (+ false positive tests)
// ═══════════════════════════════════════════

describe("guardPrematureProposal", () => {
  it("strips concrete payment proposal in phase 2", () => {
    const r = guardPrematureProposal("Posso oferecer parcela de R$ 500,00 para facilitar.", 2);
    expect(r.violation).not.toBeNull();
    expect(r.violation!.rule).toBe("GUARD_4_PREMATURE_PROPOSAL");
    expect(r.violation!.action).toBe("stripped");
    expect(r.response).not.toMatch(/R\$/);
  });

  it("strips boleto proposal in phase 1", () => {
    const r = guardPrematureProposal("Gerei um boleto de R$ 1.200,00 para você.", 1);
    expect(r.violation).not.toBeNull();
  });

  it("strips pix proposal in phase 3", () => {
    const r = guardPrematureProposal("Envio o pix de R$ 300,00 agora.", 3);
    expect(r.violation).not.toBeNull();
  });

  it("does NOT trigger in phase 4 (negotiation phase)", () => {
    const r = guardPrematureProposal("Posso oferecer parcela de R$ 500,00.", 4);
    expect(r.violation).toBeNull();
  });

  it("does NOT trigger in phase 5", () => {
    const r = guardPrematureProposal("O boleto de R$ 300,00 será gerado.", 5);
    expect(r.violation).toBeNull();
  });

  // FALSE POSITIVE CHECKS — generic negotiation language must NOT trigger
  it("FP: does NOT trigger on generic 'podemos negociar' without R$", () => {
    const r = guardPrematureProposal("Podemos negociar as condições de pagamento.", 2);
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger on 'existem opções de parcelamento' without R$", () => {
    const r = guardPrematureProposal("Existem opções de parcelamento disponíveis para você.", 2);
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger when mentioning R$ without payment keyword", () => {
    const r = guardPrematureProposal("Sua dívida é de R$ 5.000,00.", 2);
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger on 'vamos conversar sobre as condições'", () => {
    const r = guardPrematureProposal("Vamos conversar sobre as condições de pagamento.", 1);
    expect(r.violation).toBeNull();
  });
});

// ═══════════════════════════════════════════
// Guard 5 — SENSITIVE_LEAK (+ false positive tests)
// ═══════════════════════════════════════════

describe("guardSensitiveLeak", () => {
  it("sanitizes internal UUID IDs", () => {
    const r = guardSensitiveLeak("Seu tenant_id: 12345678-abcd-1234-abcd-123456789abc foi localizado.");
    expect(r.violation).not.toBeNull();
    expect(r.violation!.rule).toBe("GUARD_5_SENSITIVE_LEAK");
    expect(r.violation!.action).toBe("sanitized");
    expect(r.response).not.toMatch(/tenant_id/i);
  });

  it("sanitizes session_id references", () => {
    const r = guardSensitiveLeak("Sua session_id = abcd1234-ef56-7890 está expirada.");
    expect(r.violation).not.toBeNull();
    expect(r.response).not.toMatch(/session_id/i);
  });

  it("sanitizes system technology names", () => {
    const r = guardSensitiveLeak("Estou consultando o Supabase para buscar seus dados. Um momento.");
    expect(r.violation).not.toBeNull();
    expect(r.response).not.toMatch(/supabase/i);
  });

  it("sanitizes OpenAI reference", () => {
    const r = guardSensitiveLeak("Vou usar o OpenAI para processar. Aguarde.");
    expect(r.violation).not.toBeNull();
    expect(r.response).not.toMatch(/openai/i);
  });

  it("sanitizes JWT/bearer token", () => {
    const r = guardSensitiveLeak("Seu bearer token expirou, precisamos renovar.");
    expect(r.violation).not.toBeNull();
  });

  it("preserves safe sentences when only one has leak", () => {
    const r = guardSensitiveLeak("Boa tarde! Estou verificando no Supabase. Como posso ajudar?");
    expect(r.violation).not.toBeNull();
    // "Como posso ajudar?" should remain
    expect(r.response).toContain("Boa tarde!");
  });

  // FALSE POSITIVE CHECKS
  it("FP: does NOT trigger on 'sistema' (generic Portuguese word)", () => {
    const r = guardSensitiveLeak("Vou verificar os dados no sistema e retorno em breve.");
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger on 'banco' or 'dados' alone", () => {
    const r = guardSensitiveLeak("Seu banco enviou os dados do contrato.");
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger on 'token' without 'bearer' or 'api_key' context", () => {
    // "token" alone is NOT in the regex (we use \b word boundary with specific terms)
    const r = guardSensitiveLeak("Use o token que recebeu por SMS para acessar.");
    // This SHOULD NOT trigger because "token" alone without "bearer" or "api_key" context
    // is a user-facing term in some contexts
    // Note: our regex has \btoken\b — let me check...
    // Actually INTERNAL_SYSTEM_REGEX does NOT include bare "token" anymore, only "bearer token"
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger on normal debtor-facing text", () => {
    const r = guardSensitiveLeak("Mario, sua dívida totaliza R$ 3.500,00 com juros. Podemos negociar?");
    expect(r.violation).toBeNull();
  });
});

// ═══════════════════════════════════════════
// Guard 6 — FABRICATED_URL
// ═══════════════════════════════════════════

describe("guardFabricatedUrl", () => {
  it("replaces fabricated URL", () => {
    const r = guardFabricatedUrl("Acesse https://pagamento-falso.com/boleto para pagar.");
    expect(r.violation).not.toBeNull();
    expect(r.violation!.rule).toBe("GUARD_6_FABRICATED_URL");
    expect(r.response).toContain("[link será enviado em seguida]");
  });

  it("allows whitelisted zapsign domain", () => {
    const r = guardFabricatedUrl("Acesse https://app.zapsign.com.br/doc/123 para assinar.");
    expect(r.violation).toBeNull();
  });

  it("allows whitelisted supabase domain", () => {
    const r = guardFabricatedUrl("Baixe em https://fpbpsemgbynkwzbcpixa.supabase.co/storage/boleto.pdf");
    expect(r.violation).toBeNull();
  });
});

// ═══════════════════════════════════════════
// Guard 7 — PREMATURE_CLOSURE (+ false positive tests)
// ═══════════════════════════════════════════

describe("guardPrematureClosure", () => {
  it("strips 'contrato pronto' in phase 3", () => {
    const r = guardPrematureClosure("Seu contrato pronto para assinatura. Vamos prosseguir.", 3);
    expect(r.violation).not.toBeNull();
    expect(r.violation!.rule).toBe("GUARD_7_PREMATURE_CLOSURE");
    expect(r.violation!.action).toBe("stripped");
    expect(r.response).not.toMatch(/contrato pronto/i);
  });

  it("strips 'acordo finalizado' in phase 4", () => {
    const r = guardPrematureClosure("Acordo finalizado com sucesso!", 4);
    expect(r.violation).not.toBeNull();
  });

  it("strips 'vou gerar o acordo' in phase 2", () => {
    const r = guardPrematureClosure("Vou gerar o acordo para você agora.", 2);
    expect(r.violation).not.toBeNull();
  });

  it("strips 'concluímos o acordo' in phase 3", () => {
    const r = guardPrematureClosure("Concluímos o acordo, parabéns!", 3);
    expect(r.violation).not.toBeNull();
  });

  it("strips 'parabéns pelo acordo fechado' in phase 4", () => {
    const r = guardPrematureClosure("Parabéns pelo acordo fechado!", 4);
    expect(r.violation).not.toBeNull();
  });

  it("does NOT trigger in phase 5 (closure phase)", () => {
    const r = guardPrematureClosure("Parabéns pelo acordo fechado! Seu contrato foi gerado.", 5);
    expect(r.violation).toBeNull();
  });

  // FALSE POSITIVE CHECKS — normal negotiation progress must NOT trigger
  it("FP: does NOT trigger on 'vamos avançar na negociação'", () => {
    const r = guardPrematureClosure("Ótimo, vamos avançar na negociação.", 3);
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger on 'podemos seguir com as condições'", () => {
    const r = guardPrematureClosure("Podemos seguir com as condições apresentadas.", 4);
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger on 'vamos fechar os detalhes'", () => {
    const r = guardPrematureClosure("Vamos fechar os detalhes do pagamento.", 4);
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger on 'excelente escolha'", () => {
    const r = guardPrematureClosure("Excelente escolha! Vamos ao próximo passo.", 3);
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger on 'combinado' or 'entendido'", () => {
    const r = guardPrematureClosure("Combinado! Vou registrar essa condição.", 3);
    expect(r.violation).toBeNull();
  });

  it("FP: does NOT trigger on mentions of 'contrato' without closure verb", () => {
    const r = guardPrematureClosure("Sobre o contrato, precisamos confirmar seu endereço.", 3);
    expect(r.violation).toBeNull();
  });
});

// ═══════════════════════════════════════════
// Guard 8 — INFLATED_VALUE
// ═══════════════════════════════════════════

describe("guardInflatedValue", () => {
  it("logs violation when value exceeds limit + 10%", () => {
    const v = guardInflatedValue("Sua dívida é de R$ 1.500,00.", 1000);
    expect(v).toHaveLength(1);
    expect(v[0].rule).toBe("GUARD_8_INFLATED_VALUE");
    expect(v[0].action).toBe("logged");
  });

  it("does NOT trigger within 10% tolerance", () => {
    const v = guardInflatedValue("Sua dívida é de R$ 1.090,00.", 1000);
    expect(v).toHaveLength(0);
  });

  it("does NOT trigger when valorComJuros is undefined", () => {
    const v = guardInflatedValue("Sua dívida é de R$ 50.000,00.", undefined);
    expect(v).toHaveLength(0);
  });

  it("does NOT trigger when valorComJuros is 0", () => {
    const v = guardInflatedValue("R$ 100,00.", 0);
    expect(v).toHaveLength(0);
  });
});

// ═══════════════════════════════════════════
// Integration — applyHardGuards orchestrator
// ═══════════════════════════════════════════

describe("applyHardGuards — orchestration", () => {
  const baseCtx = {
    intent: "unclear",
    phase: 4,
    cpfConfirmed: false,
    inboundMessage: "oi",
    valorComJuros: undefined as number | undefined,
  };

  it("runs all guards in sequence on a clean response", () => {
    const result = applyHardGuards({ ...baseCtx, response: "Boa tarde, como posso ajudar?" });
    expect(result.violations).toHaveLength(0);
    expect(result.response).toBe("Boa tarde, como posso ajudar?");
  });

  it("can trigger multiple guards on a messy response", () => {
    const result = applyHardGuards({
      ...baseCtx,
      response: "Verifico no Supabase. Acesse https://fake.com/pay agora.",
    });
    const rules = result.violations.map(v => v.rule);
    expect(rules).toContain("GUARD_5_SENSITIVE_LEAK");
    expect(rules).toContain("GUARD_6_FABRICATED_URL");
  });

  it("guard 3 replaces entire response regardless of other issues", () => {
    const result = applyHardGuards({
      ...baseCtx,
      intent: "debt_denial",
      inboundMessage: "já paguei isso",
      response: "Vou gerar o boleto de R$ 500 via https://fake.com",
    });
    expect(result.response).toContain("comprovante de pagamento");
    // After guard 3 replaced, guards 6 (fabricated URL) should NOT find the old response
  });

  it("guard 4 + 7 don't fire in phase 5", () => {
    const result = applyHardGuards({
      ...baseCtx,
      phase: 5,
      response: "Parabéns pelo acordo fechado! Parcela de R$ 500,00 gerada.",
    });
    const rules = result.violations.map(v => v.rule);
    expect(rules).not.toContain("GUARD_4_PREMATURE_PROPOSAL");
    expect(rules).not.toContain("GUARD_7_PREMATURE_CLOSURE");
  });
});
