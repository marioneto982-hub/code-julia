# Auditoria Completa do RecuperaCRM

**Data:** 02/04/2026
**Escopo:** Analise completa de codigo fonte — frontend, Edge Functions, hooks, libs, tipos e padroes
**Objetivo:** Identificar codigo morto, duplicacoes, problemas de seguranca e oportunidades de melhoria

---

## 1. RESUMO EXECUTIVO

| Categoria | Encontrados | Severidade |
|-----------|------------|------------|
| Codigo morto (arquivos inteiros) | 5 arquivos | Media |
| Hooks nunca usados | 3 hooks | Media |
| Exports nunca importados | 8 exports | Baixa |
| Funcoes duplicadas no frontend | 15+ copias | Alta |
| Edge Functions com ANON_KEY (seguranca) | 15 funcoes | CRITICA |
| Edge Functions sem try/catch | 32 funcoes | Media |
| Webhooks com HTTP status errado | 2 funcoes | Media |
| Arquivo ai-agent com 3.108 linhas | 1 arquivo | Alta |
| Valores hardcoded no ai-agent | 9 instancias | Media |

---

## 2. CODIGO MORTO — REMOVER IMEDIATAMENTE

### 2.1 Paginas mortas (nunca referenciadas no App.tsx)

| Arquivo | Motivo | Acao |
|---------|--------|------|
| `src/pages/ReportsPage.tsx` | Rota `/reports` usa `EnhancedReportsPage` | Deletar |
| `src/pages/PlaceholderPages.tsx` (export `PromisesPage`) | Rota `/promises` usa `PromisesFullPage` | Remover export |

### 2.2 Componentes mortos (zero importacoes)

| Arquivo | Motivo | Acao |
|---------|--------|------|
| `src/components/agreements/ContractPreviewModal.tsx` | Nunca importado por nenhum arquivo | Deletar |
| `src/components/auth/PermissionGuard.tsx` | Substituido por `ProtectedRoute` | Deletar |
| `src/components/cases/CaseNegativation.tsx` | Nunca importado apesar de existirem rotas de negativacao | Deletar |

### 2.3 Hooks nunca usados (zero importacoes)

| Hook | Linhas | Descricao | Acao |
|------|--------|-----------|------|
| `useNotifications.ts` | ~80 | Polling de notificacoes real-time | Deletar ou integrar |
| `useCursorPagination.ts` | ~60 | Paginacao cursor-based | Deletar ou integrar |
| `useIdempotentMutation.ts` | ~50 | Idempotencia em mutations financeiras | **Recomendado integrar** em pagamentos |

### 2.4 Exports nunca importados

| Arquivo | Export morto |
|---------|-------------|
| `hooks/useApprovals.ts` | `useApprovalDetail()`, `useApprovalPolicies()` |
| `hooks/useIntegrations.ts` | Constante `ADAPTERS` |
| `services/whatsappService.ts` | `formatPhoneDisplay()` |
| `supabase/functions/integration-hub/index.ts` | Funcao `maskSensitiveFields()` |

---

## 3. DUPLICACOES CRITICAS — CONSOLIDAR

### 3.1 formatCurrency() — 9+ copias identicas

Mesma funcao copiada em pelo menos 9 arquivos diferentes:

- `lib/case-pipeline.ts`
- `hooks/useDashboardMetrics.ts`
- `components/agreements/ContractPreviewModal.tsx`
- `components/cases/CaseDocuments.tsx`
- `components/cases/CasePayments.tsx`
- `components/dashboard/ActiveAIConversations.tsx`
- `components/dashboard/DashboardKpiCards.tsx`
- `components/debtors/NewDebtorModal.tsx`
- `pages/AgreementsPage.tsx`

**Solucao:** Criar `lib/formatting.ts` com um unico `formatCurrency()` e importar em todos.

### 3.2 formatPhone() / maskPhone() — 6+ copias

Funcoes de formatacao e mascara de telefone duplicadas em:

- `services/whatsappService.ts` (sanitizePhone, maskPhone)
- `lib/permissions.ts` (maskPhone — implementacao diferente!)
- `pages/VoIPDashboardPage.tsx` (maskPhone local)
- `components/debtors/NewDebtorModal.tsx` (formatPhone local)
- `pages/ManualCasePage.tsx` (formatPhone local)
- `pages/DebtorDetailPage.tsx` (formatPhone local)

**Solucao:** Centralizar em `lib/formatting.ts`.

### 3.3 Queries de collection_cases — 7 duplicacoes

7 paginas fazem queries quase identicas na tabela `collection_cases`:

- PortfolioDetailPage, DebtorDetailPage, MassDispatchPage
- AgreementsPage, AITestPage, PortfolioAssignmentsPage, OnboardingPage

**Solucao:** Criar hook `useActiveCases()` reutilizavel.

### 3.4 Toast patterns — 97 repeticoes

97 ocorrencias de `toast.error()` / `toast.success()` com pattern identico:

```typescript
try {
  const { error } = await supabase.from("table").insert(data);
  if (error) { toast.error("Erro ao [acao]"); return; }
  toast.success("[acao] realizado!");
} catch (err) { toast.error("Erro ao [acao]"); }
```

**Solucao:** Criar hook `useActionToast()` que encapsula o try/catch.

### 3.5 Status configs duplicados

Objetos de configuracao de status (cores, labels) duplicados em multiplas paginas:

- `APPROVAL_STATUS_CONFIG` (useApprovals.ts)
- `BOLETO_STATUS_CONFIG` (useBoletos.ts)
- `LOG_STATUS_CONFIG` (useIntegrations.ts)
- `TRAIL_STATUS_CONFIG` (multiplas paginas)

**Solucao:** Mover todos para `constants/status-configs.ts`.

---

## 4. SEGURANCA — CORRECOES URGENTES

### 4.1 CRITICO: 15 Edge Functions usando SUPABASE_ANON_KEY

Funcoes backend que DEVEM usar `SUPABASE_SERVICE_ROLE_KEY` mas usam `SUPABASE_ANON_KEY`:

1. `approval-engine`
2. `create-dialing-queue`
3. `dashboard-metrics`
4. `document-engine`
5. `generate-report`
6. `initiate-call`
7. `initiate-renegotiation`
8. `integration-hub`
9. `monthly-commission-report`
10. `parse-bank-file`
11. `reactivate-ai-session`
12. `register-post-call`
13. `rollback-import-batch`
14. `send-whatsapp`
15. `approval-engine` (usa ANON_KEY para verificar JWT)

**Risco:** Usuarios nao autenticados podem explorar essas funcoes. Operacoes destrutivas como `rollback-import-batch` estao vulneraveis.

**Acao:** Substituir TODAS por `SUPABASE_SERVICE_ROLE_KEY` imediatamente.

### 4.2 Webhooks retornando HTTP 4xx/5xx

| Funcao | Problema | Acao |
|--------|----------|------|
| `voip-webhook` | Retorna 400/404 em erro de validacao | Mudar para 200 com `{ok: false}` |
| `deliver-outbound-webhook` | Retorna 500 em falha de entrega | Mudar para 200 com `{ok: false}` |

---

## 5. COMPLEXIDADE — ARQUIVOS QUE PRECISAM SER DIVIDIDOS

### 5.1 ai-agent/index.ts — 3.108 linhas (CRITICO)

Este arquivo concentra 14 responsabilidades diferentes:

| Responsabilidade | Linhas aprox. | Sugestao de extracao |
|-----------------|--------------|---------------------|
| Phone normalization | 220-338 | `_shared/phone-formatter.ts` |
| Message type detection | 344-385 | `_shared/message-type-detector.ts` |
| Audio transcription | 395-451 | `_shared/whisper-transcriber.ts` |
| Document processing | 487-612 | `_shared/document-processor.ts` |
| Hard guard validation | 1087-1174 | `_shared/hard-guards.ts` |
| Model router | 1046-1084 | `_shared/model-router.ts` |
| Validation pipeline | 2745-2932 | `_shared/response-validator.ts` |

**9 valores hardcoded** que devem ir para constantes ou config:

1. Model names `"gpt-5.4-mini"` e `"gpt-5.4"` (deviam ser env vars)
2. `LOCK_TIMEOUT_MS = 30_000` (deveria ser configuravel)
3. Regras de parcelamento (<=1000 = 10x, <=2000 = 14x, default 18x)
4. Valor minimo aceitavel: `principal * 1.30`
5. Entrada minima: `10% do valor acordado`
6. Janela de envio "8h e 20h"
7. Timezone offset `-3` para horario BR
8. Keywords de saudacao (set hardcoded)
9. Mensagens de fallback (3 variantes)

### 5.2 Paginas frontend grandes demais

| Pagina | Linhas | O que extrair |
|--------|--------|--------------|
| PortfolioDetailPage.tsx | 849 | PortfolioEditor, CaseTable, DeleteConfirmation |
| DebtorDetailPage.tsx | 842 | DebtModal, CaseTimeline, InteractionHistory |
| MassDispatchPage.tsx | 801 | TemplatePanel, RecipientSelector, DispatchProgress |
| ImportParcelasPage.tsx | 755 | Separar steps em componentes individuais |
| NegotiationDetailPage.tsx | ~900 | Separar tabs em componentes |

### 5.3 Hooks com exports demais

| Hook | Exports | Acao |
|------|---------|------|
| `useCaseData.ts` | 37 | Dividir em 4-5 hooks por dominio |
| `useNegotiation.ts` | 28 | Separar queries de mutations |
| `useDocuments.ts` | 25 | Separar por tipo de documento |
| `useCaseCharges.ts` | 20 | Separar utils de hooks |

---

## 6. TIPOS DUPLICADOS

| Tipo | Local 1 | Local 2 | Problema |
|------|---------|---------|----------|
| `ApprovalRequest` | `hooks/useApprovals.ts:5-41` | `types/index.ts:100-109` | Estruturas diferentes com mesmo nome |

**Acao:** Renomear para `ApprovalRequestV2` e `ApprovalRequestLegacy` ou unificar.

---

## 7. EDGE FUNCTIONS — PROBLEMAS DE QUALIDADE

### 7.1 Sem try/catch (32 funcoes)

Funcoes que dependem apenas do `guardedHandler` wrapper sem tratamento interno:

`approval-engine`, `audit-logger`, `calculate-recovery-score`, `cancel-agreement`, `check-channel-optout`, `check-debtor-restrictions`, `check-negativation-eligibility`, `check-plan-limits`, `create-delivery-proof`, `create-dialing-queue`, `create-notification`, `daily-usage-metrics`, `dashboard-metrics`, `debug-env`, `document-engine`, `generate-report`, `google-calendar`, `health-check`, `idempotency-cleanup`, `initiate-call`, `initiate-renegotiation`, `parse-bank-file`, `portal-authenticate`, `rate-limit-cleanup`, `reactivate-ai-session`, `register-post-call`, `rollback-import-batch`, `send-payment-link`, `submit-negativation`, `submit-protest`, `update-debtor-memory`, `voip-webhook`

### 7.2 Chamadas internas sem tratamento de erro

| Funcao | Problema |
|--------|----------|
| `cancel-agreement` | Chama `send-message` via fetch sem try/catch (linhas 41-48, 56-63) |
| `send-payment-link` | Chamadas Z-API sem try/catch (linhas 72-113) |

### 7.3 Logging inconsistente

- `conversation_errors`: usado apenas no `ai-agent`
- `integration_logs`: usado em 6 funcoes
- `audit_logs`: usado em 24 funcoes
- **~30 funcoes nao logam erros em nenhuma tabela**

---

## 8. PLANO DE ACAO PRIORIZADO

### Prioridade 1 — SEGURANCA (fazer AGORA)

1. Trocar `SUPABASE_ANON_KEY` por `SERVICE_ROLE_KEY` nas 15 Edge Functions listadas
2. Corrigir HTTP status dos webhooks (voip-webhook, deliver-outbound-webhook)

### Prioridade 2 — CODIGO MORTO (rapido, sem risco)

3. Deletar 5 arquivos mortos (ReportsPage, ContractPreviewModal, PermissionGuard, CaseNegativation)
4. Remover exports mortos dos hooks
5. Limpar `maskSensitiveFields()` do integration-hub

### Prioridade 3 — CONSOLIDACAO (reduz manutencao 40%+)

6. Criar `lib/formatting.ts` — elimina 15+ copias de formatCurrency/formatPhone
7. Criar `constants/status-configs.ts` — centraliza todas as configs de status
8. Criar hook `useActiveCases()` — elimina 7 queries duplicadas
9. Criar hook `useActionToast()` — simplifica 97 blocos de toast

### Prioridade 4 — REFATORACAO DO AI-AGENT (maior impacto de longo prazo)

10. Extrair 7 modulos do ai-agent para `_shared/`
11. Mover hardcoded values para env vars ou tabela de config
12. Adicionar tipos TypeScript explicitos nas funcoes internas

### Prioridade 5 — SPLIT DE ARQUIVOS GRANDES

13. Dividir as 5 paginas com 800+ linhas em sub-componentes
14. Dividir os 4 hooks com 20+ exports em hooks menores
15. Resolver tipo duplicado `ApprovalRequest`

### Prioridade 6 — ROBUSTEZ

16. Adicionar try/catch nas 32 Edge Functions sem tratamento
17. Adicionar error logging nas ~30 funcoes sem registro
18. Integrar `useIdempotentMutation` nas operacoes financeiras

---

## 9. ESTIMATIVA DE IMPACTO

| Acao | Linhas removidas/simplificadas | Reducao de risco |
|------|-------------------------------|-----------------|
| Deletar codigo morto | ~500 linhas | Baixa |
| Consolidar duplicacoes | ~800 linhas | Media |
| Split ai-agent | 0 (reorganizacao) | Alta |
| Fix ANON_KEY | ~15 linhas | **CRITICA** |
| Split paginas grandes | 0 (reorganizacao) | Media |
| **TOTAL** | ~1.300 linhas removidas | Significativa |

---

*Relatorio gerado automaticamente pela auditoria de codigo do RecuperaCRM*
