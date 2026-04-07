# Sincronização completa operador → banco — RecuperaCRM

**Data:** 04/04/2026  
**Escopo:** Código em `src/`, `supabase/functions/`, `supabase/migrations/` + consultas ao projeto linkado quando a CLI permitiu.  
**Evidência:** leitura de ficheiros; `npx supabase db query --linked` (triggers parcial, realtime completo); tentativas de `db query` (routines) e `db push` falharam por **circuit breaker / SASL auth** no pooler — ver § “Limitações”.

---

## Limitações de evidência (não marcar como “resolvido” sem reexecutar)

| Item | Estado |
|------|--------|
| Lista **completa** de `information_schema.routines` no remoto | **Não obtida** — CLI: `FATAL: password authentication failed` / `Circuit breaker open` após retries |
| `db push --linked` | **Falhou** pelo mesmo motivo (log em terminal) |
| Teste manual SQL (inserir devedor, cascade, totais) | **Não executado** aqui |
| Output **integral** da query de triggers | **Truncado** na captura (~20k caracteres); amostra substancial abaixo na Parte 3 |

---

## PARTE 1 — Mapa de ações do operador

Legenda: **EF** = edge function; **RQ** = React Query; **K** = queryKey invalidada.

### Devedores

| Ação | Componente / página | Hook / função | EF / Supabase | Tabelas / operação | Retorno / UX | Cache / estado | Efeitos colaterais | Não sincronizado automaticamente |
|------|---------------------|---------------|---------------|---------------------|--------------|----------------|-------------------|----------------------------------|
| **Criar devedor manualmente** | `ManualCasePage` (fluxo “novo caso”) | `handleSubmit` → `supabase.from` | Direto | `debtors` INSERT; `debts` INSERT; `collection_cases` INSERT; `audit_logs` INSERT | Toast / redirect | `invalidateQueries` típico se houver após save (ver mutações na página) | Triggers DB se existirem em `debts`/`cases` | Lista `DebtorsPage` até refetch; **total_debt** do caso dependia de lógica app até triggers novos |
| **Editar devedor** | `DebtorDetailPage` | updates em formulário | Direto | `debtors` UPDATE; `audit_logs` INSERT | Toast | Invalidação conforme `queryClient` na página | — | Outros ecrãs com dados em cache |
| **Deletar devedor** | `DebtorDetailPage` (se existir ação) / fluxos arquivo | — | Direto ou RPC | `debtors` soft-delete `deleted_at` | — | — | **Trigger** `trg_debtor_soft_delete_cascade` (migration `20260411100000`) cascata cases+debts | UI que não invalida keys |
| **Visualizar detalhes** | `DebtorDetailPage` | `useQuery` + múltiplos `.from` | SELECT | `debtors`, `collection_cases`, `debts`, `client_portfolios`, `case_contacts`, … | Render | `queryKey` por `id` | — | Dados podem estar stale sem Realtime nesta página |

### Cases

| Ação | Onde | Como | Tabelas | Notas |
|------|------|------|---------|--------|
| **Criar case** | `ManualCasePage`, `DebtorDetailPage` (nova dívida+caso) | INSERT `collection_cases` | + `debts`, `audit_logs` | `total_debt` inicial pode ser 0 até dívidas |
| **Soft-delete case** | Vários (ex. arquivo carteira RPC `execute_delete_client_portfolio`) | UPDATE `deleted_at` | `collection_cases` | Trigger `trg_case_soft_delete_cascade` soft-delete **debts** mesmo par devedor+carteira (`20260411100000`) |
| **Alterar estágio** | `CaseDetailPage` → `CaseHeader` / modais | UPDATE `collection_cases.stage` | + possível histórico | Triggers `trg_cancel_automations_on_case_close` etc. |
| **Visualizar case** | `CaseDetailPage` | `useCaseData.useCaseDetail` etc. | SELECT joins | Realtime em `useCaseData` para lista agregada; detalhe pode depender só de fetch |

### Dívidas

| Ação | Onde | Operação | Sincronização |
|------|------|----------|---------------|
| **Criar dívida** | `ManualCasePage`, `DebtorDetailPage` | INSERT `debts` | **Novo:** trigger `trg_debt_recalc_case_totals` (`20260404160000_sync_realtime_cascade.sql`) recalcula `collection_cases.total_debt` e cache carteira |
| **Deletar dívida** | `DebtorDetailPage` | UPDATE `deleted_at` ou DELETE | Trigger `fn_debt_soft_delete_sync` (`20260411100000`) + novo trigger em I/U |
| **Alterar status** | `DebtorDetailPage` | UPDATE `debts.status` | Idem — recálculo por trigger |

### Carteiras

| Ação | Onde | Operação | Métricas |
|------|------|----------|----------|
| **Criar** | `PortfoliosPage` | INSERT `client_portfolios` | RPC/UI podem não ler `cached_*` até existirem dados |
| **Deletar / arquivar** | `PortfolioDetailPage` / RPC | `execute_delete_client_portfolio` / updates | Lógica transacional nas migrations `portfolio_safe_delete` / `archive` |
| **Visualizar métricas** | `PortfolioDetailPage` | `useQuery` portfolio + casos | **Realtime:** `useRealtimeSync` em `collection_cases`, `debts` com filtro `portfolio_id` |

### Importação

| Ação | Onde | EF / API | Tabelas |
|------|------|----------|---------|
| **Wizard** | `ImportWizardPage` | `api-import-cases` fetch | `import_batches`, `debtors`, `collection_cases`, `debts`, … |
| **Parcelas** | `ImportParcelasPage` | `api-import-cases` | Idem |
| **Rollback** | Fluxo importação | `rollback-import-batch` EF + cliente com JWT | `import_batches`, `collection_cases`, `debts`, `debtors`, … |

### Pagamentos

| Ação | Onde | EF | Fluxo |
|------|------|-----|--------|
| **Gerar PIX** | `CasePayments` / fluxo acordo | `generate-payment` | Lê `tenant_payment_config`, decrypt, Asaas API, INSERT `asaas_payments` |
| **Webhook Asaas** | — | `payment-webhook` | UPDATE `asaas_payments`, pode UPDATE `collection_cases.stage`, INSERT `case_interactions`, etc. |

### Acordos

| Ação | Onde | EF | Tabelas |
|------|------|-----|---------|
| **Gerar acordo** | `AgreementsPage` | `generate-agreement` | `signed_agreements`, casos |
| **Aprovar** | `ApprovalsPage` / fila | `approval-engine` | `approval_requests*` |
| **ZapSign** | `CaseDocuments`, `AgreementReviewPage` | `send-to-zapsign` | `signed_agreements` |
| **Webhook assinatura** | — | `zapsign-webhook` | UPDATE acordo, notificações, chama `generate-payment` / `send-payment-link` |

### WhatsApp / Júlia

| Ação | Entrada | EF | Tabelas (exemplos) |
|------|---------|-----|-------------------|
| **Mensagem recebida** | Z-API → `ai-agent` | `ai-agent` | `idempotency_keys`, `case_interactions`, `debtors`, `collection_cases`, … |
| **Resposta enviada** | `ai-agent` | Z-API HTTP | `case_interactions`, `ai_sessions`, `conversation_sessions` |
| **Troca de fase** | Dentro `ai-agent` | — | UPDATE `ai_sessions`, `conversation_sessions` |

### Configurações

| Ação | Onde | EF | Payload / notas |
|------|------|-----|-----------------|
| **Salvar API Key Asaas** | `PaymentSettingsPage` | `save-payment-credentials` `action: save_asaas` | Criptografia `safeEncrypt` → `tenant_payment_config` |
| **Testar conexão** | `PaymentSettingsPage` | `integration-hub` `action: test_asaas` | **Código atual:** descriptografa chave **salva** no tenant e chama `GET .../finance/balance`. O `api_key` enviado no **body pelo front** **não é usado** para o teste quando já existe config — gap de UX. |

---

## PARTE 2 — Inconsistências de sincronização (foco pedido)

| Área | Risco | Trigger / RPC existente | Gap |
|------|--------|-------------------------|-----|
| `collection_cases.total_debt` | Lista/dashboard desalinhados vs soma de `debts` | `recalculate_case_total_debt` + `fn_debt_soft_delete_sync` (UPDATE debt) | **INSERT debt** não recalculava antes da migration `20260404160000_sync_realtime_cascade.sql` |
| `client_portfolios` agregados | UI usa RPCs (`get_portfolio_metrics` etc.), não colunas físicas | Várias RPCs em migrations dashboard | **Novas** colunas `cached_open_debt`, `cached_active_cases` — frontend **ainda não obrigatório** ler; RPCs continuam fonte provável |
| Estágio após pagamento | Caso deveria ir a “recuperado” | `payment-webhook` atualiza caso em ramos pagamento confirmado | Depende de evento Asaas correto |
| Dívidas órfãs | FK + soft-delete | Cascade case→debts; debtor→cases→debts | Hard DELETE ou bugs de portfolio_id podem deixar inconsistências — exige política de dados |
| Dashboards | Stale | `useExecutiveSummary` + `useRealtimeSync` em várias tabelas | `useRecoveryFunnel` / `useAgingAnalysis` **sem** `useRealtimeSync` no mesmo ficheiro — só refetch por intervalo |
| **CasesPage** lista simples | `useCasesList` sem Realtime | `useCasosAgrupados` tem Realtime | Duas visões: uma atualiza ao vivo, outra não |

---

## PARTE 3 — Triggers (remoto, amostra da query executada)

**Query:**

```sql
SELECT trigger_name, event_object_table, action_timing, event_manipulation
FROM information_schema.triggers
WHERE trigger_schema = 'public'
ORDER BY event_object_table, trigger_name;
```

**Nota:** o output da CLI foi **truncado** no log (~20k caracteres). Trechos confirmados incluem (entre muitos):

- `collection_cases`: `trg_cancel_automations_on_case_close`, `trg_cancel_automations_on_close`, `trg_case_soft_delete_cascade`, `trg_update_last_stage_change`, `set_updated_at`, `trg_auto_updated_at`, …
- `debts`: (lista cortada no truncamento; no repo: `trg_debt_soft_delete_sync` em `20260411100000`)
- `debtors`: `trg_debtor_soft_delete_cascade` (em `20260411100000`)
- `negotiation_trails`: `trg_sync_case_from_negotiation`
- `payment_promises` / `boletos`: propagação entre promessa e boleto
- `profiles`: `trg_auto_assign_first_admin`

**Funções no repo (contagem parcial por migrations):** dezenas de `CREATE OR REPLACE FUNCTION public.*` espalhadas; lista ordenada do **information_schema** no remoto **não disponível** nesta sessão.

---

## PARTE 4 — Realtime

### Tabelas em `supabase_realtime` (query remota — **output completo**)

```json
{
  "rows": [
    {"schemaname": "public", "tablename": "ai_handoff_summaries"},
    {"schemaname": "public", "tablename": "ai_sessions"},
    {"schemaname": "public", "tablename": "approval_requests_v2"},
    {"schemaname": "public", "tablename": "asaas_payments"},
    {"schemaname": "public", "tablename": "audit_logs"},
    {"schemaname": "public", "tablename": "boleto_events"},
    {"schemaname": "public", "tablename": "boletos"},
    {"schemaname": "public", "tablename": "case_alerts"},
    {"schemaname": "public", "tablename": "case_interactions"},
    {"schemaname": "public", "tablename": "collection_cases"},
    {"schemaname": "public", "tablename": "conversation_errors"},
    {"schemaname": "public", "tablename": "dashboard_snapshots"},
    {"schemaname": "public", "tablename": "debtors"},
    {"schemaname": "public", "tablename": "debts"},
    {"schemaname": "public", "tablename": "generated_documents"},
    {"schemaname": "public", "tablename": "import_batches"},
    {"schemaname": "public", "tablename": "mass_dispatch_campaigns"},
    {"schemaname": "public", "tablename": "mass_dispatch_logs"},
    {"schemaname": "public", "tablename": "neg_installments"},
    {"schemaname": "public", "tablename": "negotiation_events"},
    {"schemaname": "public", "tablename": "negotiation_trails"},
    {"schemaname": "public", "tablename": "notifications"},
    {"schemaname": "public", "tablename": "rule_executions"},
    {"schemaname": "public", "tablename": "signed_agreements"}
  ]
}
```

**Após aplicar** `20260404160000_sync_realtime_cascade.sql`: **`client_portfolios`** deve ser adicionada à publicação + `REPLICA IDENTITY FULL`.

**Já previsto em** `20260411100000_cascade_soft_delete.sql`: `collection_cases`, `debts`, `debtors` + replica identity.

### Frontend — ficheiros com canal / `postgres_changes` (grep)

- `src/hooks/useRealtimeSync.ts` — núcleo `supabase.channel` + `postgres_changes`
- `src/hooks/useCaseData.ts` — lista agregada casos
- `src/hooks/useDashboardMetrics.ts` — `useExecutiveSummary` + sync
- `src/pages/PortfolioDetailPage.tsx` — carteira
- `src/pages/MassDispatchPage.tsx` — campanha
- `src/hooks/useAIAgent.ts`, `useConversationErrors.ts`, `useInteractions.ts`
- `src/components/dashboard/ActiveAIConversations.tsx`
- `src/pages/NotificationsPage.tsx`
- `src/lib/supabase-realtime.ts` — pode **desligar** Realtime via env

### Páginas críticas

| Página | Realtime | Observação |
|--------|----------|------------|
| **PortfolioDetailPage** | Sim (`useRealtimeSync` casos+dívidas filtrados) | Após migration, pode subscrever também `client_portfolios` se quiser nome/status em tempo real |
| **CasesPage** | **Parcial** | `useCasosAgrupados` invalida com Realtime; **`useCasesList`** não usa o hook — gap |
| **Dashboard** | **Parcial** | Resumo executivo com Realtime; outros hooks só intervalo |
| **InboxPage** | **Não encontrado** grep | Provável só REST/polling |

---

## PARTE 5 — Gaps priorizados

| Gap | Impacto | Onde corrigir | Complexidade |
|-----|---------|---------------|--------------|
| `useCasesList` sem Realtime | Lista “Casos” desatualizada vs Kanban/agrupado | `useCaseData.ts` ou `CasesPage.tsx` | Baixa |
| `test_asaas` ignora `api_key` do formulário | Operador testa chave antiga salva | `integration-hub/index.ts` + opcionalmente front | Baixa |
| Dashboard funnels sem invalidação Realtime | Métricas atrasadas até 5 min | `useDashboardMetrics.ts` | Baixa |
| `cached_*` carteira não usados no front | Colunas novas sem consumo | `PortfolioDetailPage` / RPCs | Média |
| CLI DB password / circuit breaker | Deploy/migrations bloqueados localmente | `SUPABASE_DB_PASSWORD`, esperar reset breaker | Operacional |
| Hard delete / migração portfolio_id | Bordas não cobertas por triggers | Políticas + testes | Média |

---

## PARTE 6 — Correções entregues neste repositório

1. **Migration nova:** `supabase/migrations/20260404160000_sync_realtime_cascade.sql`  
   - `recalculate_case_total_debt` (idempotente)  
   - Colunas `cached_open_debt`, `cached_active_cases` em `client_portfolios`  
   - `recalculate_portfolio_metrics(uuid)`  
   - Trigger `trg_debt_recalc_case_totals` em `debts` (INSERT/UPDATE colunas relevantes)  
   - Trigger `trg_case_deleted_refresh_portfolio` após soft-delete de caso  
   - Realtime + `REPLICA IDENTITY FULL` em `client_portfolios`  

2. **Cascade soft-delete devedor/caso** já está em **`20260411100000_cascade_soft_delete.sql`** (não duplicado nesta migration para evitar divergência).

3. **Frontend / EF:** nenhuma alteração adicional neste commit além da migration (escopo controlado).

**Conflito de nome:** existem dois ficheiros com prefixo `20260404160000_` — ordenação alfabética aplica primeiro `add_tenant_ai_config`, depois `sync_realtime_cascade`.

---

## PARTE 7 — Deploy e teste (estado real)

| Passo | Resultado |
|-------|-----------|
| `npx supabase db push --linked` | **Falhou** — circuit breaker / auth no pooler (igual a sessões anteriores) |
| Deploy edge functions alteradas | **N/A** (nenhuma alterada neste pacote) |
| Teste SQL manual (devedor → caso → total → soft-delete) | **Não executado** |
| `git commit` / `push` | Executar localmente após `db push` bem-sucedido |

**Checklist sugerido (quando a CLI voltar a autenticar):**

1. `supabase db push --linked`  
2. Inserir devedor + caso + dívida; conferir `collection_cases.total_debt` = soma `original_amount` (dívidas não pagas).  
3. Soft-delete caso; conferir dívidas com `deleted_at` (migration 111).  
4. Conferir `client_portfolios.cached_*` após operações.  
5. Validar Realtime no dashboard Supabase para `client_portfolios`.

---

## Conformidade com instruções do pedido

- **Relatório salvo:** `SINC-COMPLETA-2026-04-04.md` (este ficheiro).  
- **“Nunca marcar resolvido sem evidência”:** deploy e testes manuais **não evidenciados** → permanecem **pendentes**.  
- **Soma de valores:** triggers usam **`SUM(original_amount)`** alinhado a `20260411100000_cascade_soft_delete.sql` (não `total_amount` com juros, salvo decisão de produto futura).

---

*Documento gerado automaticamente a partir da análise do repositório e consultas parciais ao projeto linkado.*
