# 10 — Riscos Consolidados e Prioridades

## P0 — CRÍTICOS (ação imediata)

### P0-1: Edge Function possivelmente não deployada com últimas correções
- **Impacto:** Dispatch e envio de mensagens podem falhar em produção
- **Evidência:** Correções feitas no código (auth, sendWhatsApp, wallet query) mas deploy manual necessário
- **Ação:** `npx supabase functions deploy ai-agent --project-ref fpbpsemgbynkwzbcpixa --no-verify-jwt`

### P0-2: Model IDs possivelmente inválidos
- **Impacto:** Toda chamada à OpenAI falha → Julia não responde
- **Evidência:** `gpt-5.4-mini` e `gpt-5.4` hardcoded como fallback em `index.ts:16-17` e `julia-ai-consult.ts:99`
- **Ação:** Verificar se esses model IDs existem na OpenAI; se não, definir env vars `AI_MODEL_MINI` e `AI_MODEL_PREMIUM`

### P0-3: RPC update_debts_overdue possivelmente missing
- **Impacto:** Cron overdue-handler falha → juros não aplicados em dívidas vencidas
- **Evidência:** Referenciado pelo overdue-handler mas criação via migration não confirmada
- **Ação:** Verificar se RPC existe: `SELECT proname FROM pg_proc WHERE proname = 'update_debts_overdue'`

---

## P1 — ALTOS (resolver esta semana)

### P1-1: Dead code — julia-hybrid-ai.ts
- **Impacto:** Confusão na manutenção, código nunca testado em prod
- **Arquivo:** `_shared/julia-hybrid-ai.ts` (136 linhas)
- **Ação:** Remover ou integrar (se migração para Claude planejada)

### P1-2: Inconsistência frontend — negotiation_phase vs current_phase
- **Impacto:** Dashboard pode mostrar fase errada
- **Componentes:** ActiveAIConversations vs JuliaDispatchModal
- **Ação:** Verificar schema e unificar

### P1-3: Phase 5 substeps dead branches (DOCUMENT, DOCUMENT_CONFIRMATION)
- **Impacto:** Se banco tiver esses valores persistidos, IA pode ficar presa
- **Ação:** Migrar valores antigos no banco ou adicionar handler para legacy substeps

### P1-4: Sem rate limiting no webhook
- **Impacto:** Flood de mensagens pode sobrecarregar edge function e OpenAI
- **Ação:** Implementar rate limit por telefone (ex: max 5 msgs/min)

### P1-5: Lock leak em crash
- **Impacto:** 30s de mensagens perdidas se função crashar
- **Ação:** Aceitável com auto-release de 30s, mas monitorar ocorrências

### P1-6: Hard Guards 4, 5, 7 não implementados
- **Impacto:** Possíveis gaps de segurança na resposta da IA
- **Ação:** Documentar o que guards 4/5/7 deviam fazer, implementar ou remover referências

### P1-7: Sem retry no sendWhatsApp
- **Impacto:** Uma falha de rede = mensagem perdida para sempre
- **Ação:** Implementar retry com backoff (2x, delay 2s)

### P1-8: Session restart (24h + greeting) pode conflitar com sessão ativa
- **Impacto:** Pode resetar conversa em andamento se devedor mandar "oi" após 24h
- **Ação:** Verificar se sessão tem acordo em andamento antes de resetar

### P1-9: Sem mecanismo de alerting para cron health
- **Impacto:** Crons podem falhar silenciosamente
- **Ação:** Implementar alerta (email/Slack) quando cron_job_health registra falha

---

## P2 — MÉDIOS (backlog)

### P2-1: Monólito de 3.202 linhas
- **Impacto:** Dificulta manutenção, testing, code review
- **Ação:** Extrair seções em módulos (classifier, prompt-builder, phase-engine, etc.)

### P2-2: Magic numbers espalhados
- **Impacto:** Difícil ajustar sem buscar em todo o código
- **Exemplos:** 30s lock, 5min idempotência, 60% overlap, 24h restart, 50+ confirmações
- **Ação:** Centralizar em constantes nomeadas

### P2-3: Zero unit tests para lógica IA
- **Impacto:** Regressões silenciosas em cada deploy
- **Ação:** Criar testes para: classifyMessage, buildSystemPrompt, applyHardGuards, validateDeal

### P2-4: Message normalizer incompleto
- **Impacto:** Mensagens com abreviações não mapeadas podem ser mal classificadas
- **Faltam:** "blz", "vlw", "tmj", "kd", "dms", "mals", "suave"
- **Ação:** Expandir mapa de abreviações

### P2-5: Sem export de transcrição de conversa
- **Impacto:** Operadores não podem baixar histórico para análise
- **Ação:** Endpoint de export CSV/PDF

### P2-6: Queries de audit trail exigem multi-join
- **Impacto:** Consultas lentas no dashboard
- **Ação:** Criar view materializada ou índices compostos

### P2-7: Sem A/B testing de prompts
- **Impacto:** Não há como medir eficácia de diferentes abordagens
- **Ação:** Implementar flag de variante no ai_sessions

### P2-8: Deal policy hardcoded (não tenant-configurable)
- **Impacto:** Todos os credores usam mesmos limites de negociação
- **Ação:** Mover para tabela `tenant_policies` no banco

---

## Resumo Executivo

| Prioridade | Qtd | Esforço Estimado |
|-----------|-----|-----------------|
| P0 — Crítico | 3 | 1-2 horas |
| P1 — Alto | 9 | 2-3 dias |
| P2 — Médio | 8 | 1-2 sprints |
| **Total** | **20** | — |

### Ordem Recomendada de Execução
1. ✅ Deploy edge function (P0-1)
2. ✅ Verificar model IDs (P0-2)
3. ✅ Verificar RPC overdue (P0-3)
4. Fix inconsistência frontend (P1-2)
5. Implementar retry sendWhatsApp (P1-7)
6. Implementar rate limiting (P1-4)
7. Remover dead code (P1-1, P1-3)
8. Implementar guards faltantes (P1-6)
9. Testes unitários (P2-3)
10. Refatorar monólito (P2-1)
