# 03 — Módulos Shared Julia

## 3.1 julia-memory.ts (154 linhas)

**Exports:** `ShortTermMemory`, `buildShortTermMemory()`, `wouldRepeatQuestion()`

**O que faz:**
- Constrói memória de curto prazo varrendo histórico da conversa
- Rastreia 6 flags: jaPagou, pediuHumano, contestouDivida, aceitouProposta, informouDesemprego, informouDoenca
- Detecta recusas explícitas com regex (14 padrões)
- Extrai parcelas pedidas, datas prometidas
- `wouldRepeatQuestion()`: compara >60% overlap de palavras entre resposta proposta e últimas 3 respostas

**Riscos:**
- Flag `aceitouProposta` é muito permissiva — "ok", "sim" isolados podem ser falso positivo
- Overlap de 60% é magic number sem tunning
- Não persiste entre sessões (reconstruído a cada turno)

---

## 3.2 julia-understanding.ts (121 linhas)

**Exports:** `StructuredUnderstanding`, `buildUnderstanding()`

**O que faz:**
- Separa "entender" de "responder" — produz entendimento estruturado
- Extrai entidades: valor monetário, data, parcelas (via message-normalizer)
- Detecta slots faltando com base na fase (forma_pagamento, data)
- Identifica ambiguidade: resposta curta, baixa confiança, contestação, negação+negociação
- Calcula `needsAiReview` baseado em 4 critérios

**Riscos:**
- Depende 100% da classificação OpenAI — se classificador errar, understanding propaga erro
- `candidateIntents` pode acumular sem limite

---

## 3.3 julia-consult-decision.ts (109 linhas)

**Exports:** `ConsultDecision`, `shouldConsultAiAgent()`

**O que faz:**
- 10 critérios para decidir se consulta IA antes de responder
- Anti-loop: nunca consulta se já consultou neste turno
- Phase 1 é determinístico — nunca consulta
- Prioridades: low/medium/high

**Riscos:**
- Sem throttle — teoricamente cada mensagem ambígua gera uma chamada extra à OpenAI
- Custo não monitorado dessas consultas extras

---

## 3.4 julia-ai-consult.ts (136 linhas)

**Exports:** `AiConsultResult`, `consultAiAgentBeforeReply()`

**O que faz:**
- Monta prompt de supervisor com todo contexto (caso, memória, entendimento, histórico)
- Chama `gpt-5.4-mini` com temperature 0.3
- Parseia resposta JSON (suporta markdown code blocks)
- Retorna: ação recomendada, abordagem sugerida, intent ajustada, handoff

**Riscos:**
- Usa `gpt-5.4-mini` hardcoded (mesmo risco de modelo inválido)
- Parse JSON frágil — se OpenAI devolver formato inesperado, falha silenciosamente
- Sem timeout explícito na chamada fetch

---

## 3.5 julia-fallback.ts (106 linhas)

**Exports:** `FallbackResult`, `getSafeFallback()`, `shouldUseFallback()`

**O que faz:**
- Gera resposta segura quando IA falha ou permanece ambígua
- Prioridade: jaPagou > pediuHumano > contestouDivida > hardship > fase
- `shouldUseFallback()`: retorna true se consulta falhou ou confiança < 50

**Riscos:**
- Fallback de "jaPagou" diz "vou verificar e te retorno" mas não cria task/alerta
- Fallback de "pediuHumano" diz "vou te encaminhar" mas handoff pode não estar implementado

---

## 3.6 julia-hybrid-ai.ts (136 linhas) ⚠️ DEAD CODE

**Exports:** `selectModel()`, `callClaude()`

**O que faz:**
- Roteamento Gemini (simples) vs Claude (complexo)
- `callClaude()` com retry 2x e timeout 25s
- Usa `claude-sonnet-4-20250514`

**STATUS: NÃO IMPORTADO pelo ai-agent/index.ts**
- ai-agent tem seu próprio `routeModel()` que roteia entre OpenAI mini/premium
- Este módulo é dead code — nunca executado em produção
- Pode ter sido planejado para migração futura ou era versão anterior

---

## 3.7 deal-policy.ts (203 linhas)

**Exports:** `DEAL_POLICY`, `getMaxParcelas()`, `validateDeal()`

**O que faz:**
- Fonte única de verdade para regras de negociação
- MIN_TOTAL_PCT = 1.35 (135% do principal)
- MIN_ENTRADA_PCT = 0.10 (10% do total)
- Tiers: até R$1000 → 9x, até R$2500 → 15x, acima → 18x
- Valida coerência matemática (tolerância R$1,00)
- Valida data: mês atual → blocked, próximo mês → approved, além → review

**Riscos:**
- Política hardcoded — não configurável por tenant/credor
- HOLD_MAX_DAYS (5) definido mas não referenciado no ai-agent

---

## 3.8 message-normalizer.ts (216 linhas)

**Exports:** `normalizeMessage()`, `isContextDependentShortMessage()`, `extractMonetaryValue()`, `extractDateReference()`, `extractInstallments()`

**O que faz:**
- ~120 abreviações brasileiras (vc→você, tb→também, pq→porque, etc.)
- Extrai valores monetários (R$, mil, conto)
- Extrai datas (dia X, mês que vem, semana que vem)
- Detecta respostas curtas dependentes de contexto (sim, não, ok, etc.)

**Riscos:**
- Faltam abreviações comuns: "blz" (beleza), "vlw" (valeu), "tmj" (tamo junto)
- Extração monetária pode confundir "1500" (valor) com número de parcela

---

## 3.9 guardrails.ts (313 linhas)

**Exports:** `guardedHandler()`, `adminClient()`, `corsHeaders`

**O que faz:**
- Wrapper try/catch obrigatório para Edge Functions
- Idempotência via INSERT ON CONFLICT (TTL 5 min)
- CORS com whitelist de origens
- Logging estruturado para audit_logs
- Validação de inputs

**Riscos:**
- Idempotência de 5 min pode ser curta se webhook Z-API retransmitir após falhas longas
- Sem rate limiting por IP/telefone
