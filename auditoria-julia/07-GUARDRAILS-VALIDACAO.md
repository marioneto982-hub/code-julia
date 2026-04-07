# 07 — Guardrails, Hard Guards e Pipeline de Validação

## 7.1 Hard Guards (applyHardGuards — linha 1091)

Aplicados APÓS geração da resposta, ANTES de enviar ao devedor.

| Guard | Regra | Ação |
|-------|-------|------|
| GUARD_1 | Detecta pedido de foto de documento | Substitui resposta por mensagem segura |
| GUARD_2 | Detecta re-ask de CPF quando já confirmado | Remove trecho |
| GUARD_3 | Bloqueia resposta a "já paguei" que aceita sem verificar | Substitui |
| GUARD_4 | ⚠️ NÃO IMPLEMENTADO | — |
| GUARD_5 | ⚠️ NÃO IMPLEMENTADO | — |
| GUARD_6 | Detecta URLs fabricadas na resposta | Remove URLs |
| GUARD_7 | ⚠️ NÃO IMPLEMENTADO | — |
| GUARD_8 | Detecta valores inflados (acima do total real) | Substitui valores |

### Riscos:
- 3 guards não implementados (4, 5, 7) — podem ser gaps de segurança
- Guards usam regex — podem ter falsos positivos/negativos
- Não há logging de quantas vezes cada guard dispara (sem métricas)

## 7.2 Pipeline de Validação (8 Checks — linha 2839)

Aplicados APÓS hard guards, ANTES do envio final.

| # | Check | O que faz |
|---|-------|-----------|
| 1 | Double Questions | Detecta mais de 2 perguntas na mesma resposta |
| 2 | Forbidden Words | Lista de termos proibidos (ex: "processo", "SPC") |
| 3 | Wrongful Escalation | Detecta escalação sem necessidade |
| 4 | Phase Repetition | Usa `wouldRepeatQuestion()` — overlap >60% |
| 5 | Message Length | Limita tamanho da resposta (chars) |
| 6 | Phase Skip | Bloqueia salto de mais de 1 fase |
| 7 | Value Coherence | Verifica se valores mencionados batem com deal-policy |
| 8 | Tone Check | Verifica tom adequado à situação |

### Riscos:
- Check de "forbidden words" pode ser muito restritivo ou insuficiente
- Sem fallback específico quando validação falha — pode gerar resposta genérica
- Overlap de 60% (check 4) é threshold arbitrário

## 7.3 Guardrails Gerais (guardrails.ts — 313 linhas)

| Feature | Implementação |
|---------|--------------|
| Idempotência | INSERT ON CONFLICT com TTL 5 min |
| CORS | Whitelist de origens (prod + localhost) |
| Logging | console + audit_logs para erros/críticos |
| Admin Client | Supabase com service_role_key |
| Input Validation | Schema básico no guardedHandler() |

### Riscos:
- TTL 5 min pode ser curto para retransmissões longas do Z-API
- Sem rate limiting por IP ou telefone
- Sem circuit breaker para APIs externas (OpenAI, Z-API)

## 7.4 Fallback Layer

```
Fluxo de decisão:
  1. shouldConsultAiAgent() → true?
  2. consultAiAgentBeforeReply() → success?
  3. shouldUseFallback(success, confidence) → true?
  4. getSafeFallback(memory, context) → resposta segura
```

Prioridade de fallback:
1. jaPagou → "vou verificar e te retorno"
2. pediuHumano → "vou te encaminhar"  
3. contestouDivida → "me diz mais sobre o que não confere"
4. hardship → "sinto muito, vou ver como ajudar"
5. Fase 1-2 → "não entendi, pode explicar?"
6. Fase 3-4 → "me conta o que gostaria de combinar"
7. Fase 5 → "pode explicar melhor?"
