# Relatório de Execução — Fases 1 e 2
**Data:** 02/04/2026

---

## FASE 1 — LIMPEZA DE CÓDIGO MORTO

| Passo | Ação | Status | Observação |
|-------|------|--------|------------|
| 1.1 | Esvaziar ReportsPage.tsx | FEITO | Rota /reports usa EnhancedReportsPage |
| 1.2a | Esvaziar ContractPreviewModal.tsx | FEITO | Zero importações confirmado |
| 1.2b | Esvaziar PermissionGuard.tsx | FEITO | Substituído por ProtectedRoute |
| 1.2c | Esvaziar CaseNegativation.tsx | FEITO | Zero importações confirmado |
| 1.3 | Remover export PromisesPage do PlaceholderPages | FEITO | ContactsPage MANTIDO (ativo) |
| 1.4a | Esvaziar useNotifications.ts | FEITO | Zero importações |
| 1.4b | Esvaziar useCursorPagination.ts | FEITO | Zero importações |
| 1.4c | Arquivar useIdempotentMutation.ts | FEITO | Mantido com comentário — valor estratégico |
| 1.5 | Remover useApprovalDetail e useApprovalPolicies | FEITO | Zero importações confirmado |
| 1.5x | ADAPTERS no useIntegrations | MANTIDO | Descoberto que É USADO em IntegrationSettingsPage |
| 1.6x | maskSensitiveFields no integration-hub | MANTIDO | Descoberto que É USADO nas linhas 208-209 |

**Correções ao guia original:**
- ADAPTERS NÃO é código morto — 3 usos em IntegrationSettingsPage.tsx
- maskSensitiveFields NÃO é código morto — 2 usos no próprio arquivo
- formatPhoneDisplay NÃO é código morto — 2 usos em WhatsApp components

**Verificação:** TypeScript check = 0 erros nos arquivos modificados.

---

## FASE 2 — CONSOLIDAÇÃO DE FUNÇÕES DUPLICADAS

### Arquivo criado: src/lib/formatting.ts
Contém 3 funções centralizadas:
- `formatCurrency(value: number)` — fonte única de verdade
- `formatPhone(value: string)` — fonte única de verdade
- `formatCurrencyInput(value: string)` — para inputs de formulário

### Substituições de formatCurrency realizadas:

| Arquivo | Ação | Estratégia |
|---------|------|-----------|
| hooks/useDashboardMetrics.ts | Re-export de @/lib/formatting | Não quebra 3 importadores |
| lib/case-pipeline.ts | Re-export de @/lib/formatting | Não quebra 16 importadores |
| components/cases/CaseDocuments.tsx | Import + adapter local (aceita string/undefined) | Compatibilidade |
| components/cases/CasePayments.tsx | Import direto + remoção local | Limpo |
| components/dashboard/ActiveAIConversations.tsx | Import direto + remoção local | Limpo |
| components/dashboard/DashboardKpiCards.tsx | Import direto + remoção local | Limpo |
| pages/AgreementsPage.tsx | Import + adapter local (aceita string/undefined) | Compatibilidade |
| pages/DebtsPage.tsx | Import direto + remoção local | Limpo |
| pages/CaseAssignmentPage.tsx | Import direto + remoção local | Limpo |
| pages/SignedAgreementsPage.tsx | Import direto + remoção local | Limpo |
| pages/NegativationProtestPage.tsx | Import direto + remoção local | Limpo |

### Substituições de formatPhone realizadas:

| Arquivo | Ação |
|---------|------|
| pages/ManualCasePage.tsx | Import de @/lib/formatting + remoção local |
| pages/DebtorDetailPage.tsx | Import de @/lib/formatting + remoção local |

**Verificação:** TypeScript check = 0 erros novos introduzidos.
Os 39 erros TypeScript são todos pré-existentes.

---

## PRÓXIMAS FASES (pendentes)

| Fase | Descrição | Risco | Tempo estimado |
|------|-----------|-------|----------------|
| 3 | Corrigir ANON_KEY → SERVICE_ROLE_KEY em 14 Edge Functions | Médio | 45 min |
| 4 | Corrigir HTTP status dos webhooks | Baixo | 15 min |
| 5 | Extrair módulos do ai-agent (3.108 → ~2.000 linhas) | Alto | 2h |
| 6 | Mover hardcoded values para env vars | Baixo | 20 min |
| 7 | Adicionar try/catch em Edge Functions críticas | Baixo | 30 min |
| 8 | Split de páginas grandes (opcional) | Baixo | 1-2h |
| 9 | Resolver tipo ApprovalRequest duplicado | Baixo | 10 min |

---

## AÇÃO REQUERIDA NO SEU TERMINAL LOCAL

Os arquivos esvaziados precisam ser deletados via git no seu terminal:

```bash
cd C:\Users\USER\recuperacrm
git rm src/pages/ReportsPage.tsx
git rm src/components/agreements/ContractPreviewModal.tsx
git rm src/components/auth/PermissionGuard.tsx
git rm src/components/cases/CaseNegativation.tsx
git rm src/hooks/useNotifications.ts
git rm src/hooks/useCursorPagination.ts
git add -A
git commit -m "chore: limpeza de código morto + consolidação formatCurrency/formatPhone

- Removidos 6 arquivos sem importação (páginas, componentes, hooks)
- Criado lib/formatting.ts como fonte única de verdade
- Consolidado formatCurrency de 13 definições para 1
- Consolidado formatPhone de 4 definições para 1
- Re-export em case-pipeline.ts e useDashboardMetrics.ts para não quebrar importadores existentes
- Zero erros TypeScript introduzidos"
```
