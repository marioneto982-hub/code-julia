# Auditoria arquitetural — RecuperaCRM

**Data:** 04/04/2026  
**Escopo:** Código em `src/`, `supabase/functions/`, `supabase/migrations/` (evidência lida via inspeção direta; não foi executado deploy/runtime em produção).  
**Projeto Supabase:** `fpbpsemgbynkwzbcpixa`

**Nota metodológica:** Não é fisicamente possível “ler todos os arquivos” linha a linha em uma única passagem útil; este relatório prioriza **fluxos críticos**, **edge functions**, **rotas do `App.tsx`**, **migrations** das tabelas pedidas e **grep** transversal. Onde o estado de UI (loading/empty/error) não foi aberto arquivo a arquivo, isso está indicado como **não auditado por página**.

---

## 1. MAPA DO SISTEMA — FLUXO COMPLETO (WhatsApp recebido)

### Caminho principal (configuração operacional típica — webhook Z-API → `ai-agent`)

O payload da Z-API chega por HTTP POST na **Edge Function** `ai-agent` (URL documentada no projeto: `/functions/v1/ai-agent`, JWT desligado no deploy típico).

| # | Arquivo | Função / trecho | Leituras / escritas principais (Supabase) | Retorno HTTP |
|---|---------|-----------------|-------------------------------------------|--------------|
| 1 | `supabase/functions/_shared/guardrails.ts` | `guardedHandler("ai-agent", …)` | Em erro **não capturado** no handler: tentativa de `audit_logs` via `auditError` | Normalmente o handler interno; **throw global → 200** com `{ ok: false, error, code: 500 }` (ver linhas 274–312) |
| 2 | `supabase/functions/ai-agent/index.ts` | `Deno.serve(guardedHandler(...))` → handler principal (~1772+) | — | — |
| 3 | Mesmo arquivo | Ramo `isZapiWebhook(rawBody)` | **INSERT** `idempotency_keys` (`zapi-msg-…`) para deduplicação | Se insert duplicado (23505): **200** + envelope `ignored: duplicate_message` |
| 3b | Mesmo | Falha real no insert de idempotência | Log estruturado | **500** + envelope de erro (`idempotency_insert_failed`) — exceção à regra “sempre 200” |
| 4 | Mesmo | Filtros (`fromMe`, grupo, reaction, etc.) | — | **200** + `ignored` |
| 5 | Mesmo | Áudio: `transcribeAudio` | — | API **OpenAI** Whisper (`OPENAI_API_KEY`) |
| 6 | Mesmo | Sem texto após extração | — | **200** + `no_content` |
| 7 | Mesmo | `sanitizePhone` + validação | — | **200** se telefone inválido + envio Z-API de fallback |
| 8 | Mesmo | `findDebtorByPhone` | **SELECT** `debtors` (por telefone) | Se não achar devedor: **INSERT** implícito não; envia WhatsApp pedindo CPF; **200** |
| 9 | Mesmo | Caso ativo | **SELECT** `collection_cases` (por `debtor_id`, exclui estágios encerrados) | Sem caso: mensagem genérica Z-API; **200** |
| 10 | Mesmo | Registro inbound | **INSERT** `case_interactions` | — |
| 11 | Mesmo | Fluxo interno extenso | **SELECT/INSERT/UPDATE** em: `ai_agent_config`, `debts`, `ai_sessions`, `ai_agent_actions`, `ai_message_classifications`, `conversation_sessions`, `conversation_errors`, `case_promises`, `notifications`, `ai_handoff_summaries`, `ai_debtor_memory`, `integration_logs`, etc. | Depende do ramo |
| 12 | Mesmo | Resposta ao modelo | **OpenAI** Chat Completions (`OPENAI_API_KEY`, modelos `AI_MODEL_MINI` / `AI_MODEL_PREMIUM`, default `gpt-4o-mini` / `gpt-4o`) | — |
| 13 | Mesmo | Envio resposta | **POST** Z-API `/send-text` (`ZAPI_INSTANCE_ID`, `ZAPI_TOKEN`, `ZAPI_CLIENT_TOKEN`) | — |
| 14 | Mesmo | Pós-acordo / fechamento | `fetch` interno para `generate-agreement` (service role) | Assíncrono |
| 15 | Mesmo | Promessa + calendário | **INSERT** `case_promises`; `fetch` `google-calendar` | — |
| 16 | Mesmo | Atualização de sessão | **UPDATE** `ai_sessions`, `conversation_sessions` | — |
| 17 | Mesmo | Sucesso típico | — | **200** + `juliaJson` com `response`, `turn`, `phase`, etc. |
| 18 | Mesmo | `catch` interno (~3422) | `releaseLock`; opcional `sendWhatsApp` fallback | **200** + envelope `internal_error_handled` |

**Observação de produto vs código:** `GEMINI_API_KEY` é lida no topo de `ai-agent/index.ts`, mas o **roteador e as chamadas principais** inspecionadas usam **OpenAI** (`callOpenAI`). Não há chamada ativa a API Gemini no trecho grepado do arquivo — divergência em relação à narrativa “Julia = Gemini” do `CLAUDE.md`.

### Caminho alternativo (fila — `enqueue-inbound-message` → `process-message-queue` → `ai-agent`)

| # | Arquivo | Função | Tabelas | Retorno |
|---|---------|--------|---------|---------|
| 1 | `supabase/functions/enqueue-inbound-message/index.ts` | `guardedHandler` | **INSERT** `message_queue` (dedup por índice único `tenant_id`+`message_id`) | **200** ok; duplicata **200**; falha insert **500** (`errorResponse`) |
| 2 | Mesmo | `sb.functions.invoke("process-message-queue", { body: { debtor_id } })` | — | **Problema:** `invoke` **sem `await`** (linhas 71–74): processamento imediato é *best effort* e pode não completar antes do response |
| 3 | `supabase/functions/process-message-queue/index.ts` | Seleciona pendentes | **SELECT/UPDATE** `message_queue` | — |
| 4 | Mesmo | Invoca IA | `sb.functions.invoke("ai-agent", { body: { caseId, messageId, message, channel, senderPhone, fromQueue: true } })` | — |
| 5 | Mesmo | Conclusão | **UPDATE** `message_queue` → `done` / `failed` / retry | **200** (`okResponse`) ou **500** se falha na query inicial |

**Crons:** não há `cron.schedule` nas migrations do repositório apontando para `process-message-queue`; o drain da fila depende do invoke acima ou de agendamento externo (Dashboard Supabase / outro job), **não versionado neste repo**.

---

## 2. EDGE FUNCTIONS — INVENTÁRIO COMPLETO

**Total no repositório:** **65** pastas com `index.ts` em `supabase/functions/` (não 55). Todas as inspecionadas usam `guardedHandler` via `Deno.serve(guardedHandler…)` ou `serve(guardedHandler…)` do std.

**Try/catch externo:** **Sim** — implementado em `guardedHandler` (`_shared/guardrails.ts`, linhas 274–312).

**HTTP 200 em erros:** **Parcial.**  
- *Throws* não tratados no handler: **200** com `{ ok: false, … }`.  
- Vários handlers usam `errorResponse(…, 4xx/5xx)` (ex.: `enqueue-inbound-message`, `process-message-queue`, `analyze-document`).  
- `ai-agent`: quase sempre **200** no fluxo Z-API; **500** possível em falha de idempotência (ver §1).

Legenda chamadores: **FE** = frontend, **WH** = webhook fornecedor, **CR** = pg_cron/migrations, **EF** = outra edge function.

| Função | O que faz (1 linha) | Secrets / env (principais) | Tabelas (amostra: leitura/escrita) | Chamada por | Try/catch externo | 200 em erros? |
|--------|---------------------|----------------------------|-----------------------------------|-------------|-------------------|---------------|
| `ai-agent` | Orquestra Júlia: webhook Z-API, classificação, negociação, envio WhatsApp | `OPENAI_API_KEY`, `GEMINI_API_KEY` (lida), `SUPABASE_*`, `ZAPI_*` | `debtors`, `collection_cases`, `debts`, `ai_sessions`, `conversation_sessions`, `case_interactions`, `idempotency_keys`, … | Z-API **WH**, `process-message-queue` **EF**, FE (`useAIAgent`, `AITestPage`, `JuliaDispatchModal`) | Sim | Parcial (500 idempotência) |
| `send-whatsapp` | Envia texto Z-API com validação de usuário | `ZAPI_*`, `SUPABASE_SERVICE_ROLE_KEY` | `profiles`, `collection_cases`, `communication_logs`, `integration_logs` | FE `useWhatsApp` | Sim | Parcial |
| `send-message` | Mensagens outbound (inclui campanhas / limites) | `ZAPI_*` | `integration_logs`, `mass_dispatch_*`, `collection_cases`, `automation_blocks` | FE `MassDispatchPage`, outras EF | Sim | Parcial |
| `enqueue-inbound-message` | Enfileira inbound na `message_queue` | `SUPABASE_SERVICE_ROLE_KEY` | `message_queue` | Integração externa **WH**/FE | Sim | Não (500 em falhas) |
| `process-message-queue` | Processa 1 msg pendente por devedor → chama `ai-agent` | `SUPABASE_SERVICE_ROLE_KEY` | `message_queue` | `enqueue-inbound-message` **EF**, (cron não versionado) | Sim | Não (500 query) |
| `payment-webhook` | Webhook Asaas: idempotência + atualiza pagamentos/caso | `ASAAS_WEBHOOK_SECRET` (validação header) | `idempotency_keys`, `asaas_payments`, `tenant_payment_config`, `collection_cases`, `case_charges`, `case_interactions`, `audit_logs` | Asaas **WH** | Sim | Muitas falhas → **200** `{ received: true }` |
| `generate-payment` | Gera cobrança PIX/link Asaas + storage QR | `SUPABASE_SERVICE_ROLE_KEY`, credenciais Asaas em `tenant_payment_config` | `tenant_payment_config`, `collection_cases`, `signed_agreements`, `asaas_payments`, Storage `qrcodes` | `zapsign-webhook` **EF**, FE indireto | Sim | Parcial |
| `send-payment-link` | Dispara link/cobrança via Z-API | `ZAPI_*` | `asaas_payments` | `payment-webhook` **EF**, `CasePayments` FE | Sim | Parcial |
| `zapsign-webhook` | Eventos ZapSign → atualiza acordo + encadeia pagamento/mensagem | `ZAPSIGN_WEBHOOK_TOKEN`, `INTERNAL_EDGE_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` | `signed_agreements`, `collection_cases`, `audit_logs`, `notifications` | ZapSign **WH** | Sim | Parcial |
| `send-to-zapsign` | Envia documento para assinatura ZapSign | `ZAPSIGN_API_TOKEN` (via config), `SUPABASE_SERVICE_ROLE_KEY` | `signed_agreements`, `audit_logs` | FE `CaseDocuments`, `AgreementReviewPage`, `ApprovalQueuePage` | Sim | Parcial |
| `generate-agreement` | Gera/mineraliza acordo (texto/PDF pipeline interno) | `SUPABASE_SERVICE_ROLE_KEY` | `collection_cases`, `debtors`, `tenants`, `signed_agreements` | `ai-agent` **EF**, `AgreementsPage` FE | Sim | Parcial |
| `google-calendar` | OAuth / criar evento de promessa | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | (depende da ação) | `ai-agent` **EF** | Sim | Parcial |
| `analyze-document` | OCR/classificação documento via Claude | `ANTHROPIC_API_KEY` (tenant-aware) | `debtors`, `audit_logs` | FE (fluxo documentos) | Sim | **Não** (500 sem key) |
| `validate-payment-proof` | Valida comprovante (OpenAI) | `OPENAI_API_KEY` | `audit_logs` | FE / fluxo interno | Sim | Parcial |
| `integration-hub` | Hub de ações de integração (teste de conexão etc.) | `SUPABASE_SERVICE_ROLE_KEY` | Várias conforme ação | `PaymentSettingsPage`, `ZapSignSettingsPage`, `useIntegrations` | Sim | Parcial |
| `save-payment-credentials` | Persiste credenciais cifradas (Asaas/ZapSign/IA) | `ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | `tenant_payment_config`, `tenant_zapsign_config`, `tenant_ai_config` | `PaymentSettingsPage`, `ClaudeSettingsPage`, `ZapSignSettingsPage` | Sim | Parcial |
| `api-import-cases` | Importação API / wizard / parcelas | `SUPABASE_SERVICE_ROLE_KEY`, API key interna | `api_keys`, `debtors`, `collection_cases`, `debts`, `import_batches`, `client_portfolios` | `ImportWizardPage`, `ImportParcelasPage`, clientes externos | Sim | Parcial |
| `rollback-import-batch` | Rollback de lote (JWT + RLS via cliente usuário) | `SUPABASE_ANON_KEY` + JWT usuário | `profiles`, `import_batches`, `import_rows`, `collection_cases`, `debts`, `debtors`, … | FE fluxo importação | Sim | Parcial |
| `portal-authenticate` | Login portal do devedor | `SUPABASE_SERVICE_ROLE_KEY` | `debtor_portal_sessions`, `debtor_restrictions`, `debtors`, `audit_logs` | `DebtorPortalPage` | Sim | Parcial |
| `dashboard-metrics` | Agrega KPIs servidor-side | `SUPABASE_SERVICE_ROLE_KEY` | `profiles`, `collection_cases`, `debts` | FE (operacional) | Sim | Parcial |
| `document-engine` | Motor de documentos | `SUPABASE_SERVICE_ROLE_KEY` | (templates/casos — ver função) | `useDocuments` | Sim | Parcial |
| `approval-engine` | Motor de aprovações | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Conforme regras | `useApprovals` | Sim | Parcial |
| `negotiation-engine` | Motor de negociação estruturada | `SUPABASE_SERVICE_ROLE_KEY` | Acordos / parcelas | `useNegotiation` | Sim | Parcial |
| `boleto-engine` | Operações boleto | `SUPABASE_SERVICE_ROLE_KEY` | `boletos` etc. | `useBoletos` | Sim | Parcial |
| `emit-case-charge` | Emite cobrança de caso | `SUPABASE_SERVICE_ROLE_KEY` | Encargos/caso | `useCaseCharges` | Sim | Parcial |
| `parse-bank-file` | Importa arquivo retorno bancário | `SUPABASE_SERVICE_ROLE_KEY` | `bank_reconciliation_batches`, `boletos`, `bank_reconciliation_items` | `ReconciliationPage` | Sim | Parcial |
| `initiate-call` / `register-post-call` / `create-dialing-queue` | VoIP / fila de discagem | `SUPABASE_SERVICE_ROLE_KEY`, `APP_ENV` | `case_calls`, `case_contacts`, `dialing_queues`, … | `useVoIP` | Sim | Parcial |
| `voip-webhook` | Eventos de telefonia | `SUPABASE_SERVICE_ROLE_KEY` | `case_calls`, `integration_logs` | Provedor VoIP **WH** | Sim | **Sim** (okResponse com `ok:false`) |
| `deliver-outbound-webhook` | Entrega webhooks outbound HMAC | `SUPABASE_SERVICE_ROLE_KEY` | `cron_job_health`, `outbound_webhook_deliveries`, `outbound_webhook_configs` | CR (se agendado) / manual | Sim | **Sim** no catch final |
| `overdue-handler` | Juros/atualização dívidas vencidas (chama `send-message`) | `SUPABASE_SERVICE_ROLE_KEY` | RPC + mensagens | **CR** | Sim | Parcial |
| `overdue-auto-charge` | Auto cobrança PIX configurável por tenant | `SUPABASE_SERVICE_ROLE_KEY` | `tenant_auto_charge_config`, `asaas_payments`, casos | **CR** (migration `20260330200000`) | Sim | Parcial |
| `boleto-cron` | Rotina boletos | `SUPABASE_SERVICE_ROLE_KEY` | Boletos / casos | **CR** | Sim | Parcial |
| `promise-breach-check` | Alertas quebra de promessa | `SUPABASE_SERVICE_ROLE_KEY` | Promessas / interações | **CR** | Sim | Parcial |
| `promise-reminder` | Lembretes | `ZAPI_*`, `SUPABASE_SERVICE_ROLE_KEY` | `cron_job_health`, `asaas_payments`, … | **CR** | Sim | Parcial |
| `payment-reminder` | Lembretes pagamento | `SUPABASE_SERVICE_ROLE_KEY`, chama `send-message` | `cron_job_health`, `asaas_payments`, … | **CR** | Sim | Parcial |
| `scheduled-reminder` | Lembretes agendados | `ZAPI_*` | Agendamentos | **CR** | Sim | Parcial |
| `daily-ai-report` | Relatório IA diário | `SUPABASE_SERVICE_ROLE_KEY` | Métricas IA | **CR** | Sim | Parcial |
| `daily-productivity-snapshot` | Snapshot produtividade | `SUPABASE_SERVICE_ROLE_KEY` | `productivity_snapshots` | **CR** | Sim | Parcial |
| `daily-usage-metrics` | Métricas uso SaaS | `SUPABASE_SERVICE_ROLE_KEY` | `usage_metrics` / relacionadas | **CR** | Sim | Parcial |
| `sla-monitor` | Monitor SLA | `SUPABASE_SERVICE_ROLE_KEY` | SLA configs / casos | **CR** | Sim | Parcial |
| `cron-health-monitor` | Saúde dos crons | `SUPABASE_SERVICE_ROLE_KEY` | `cron_job_health` | **CR** | Sim | Parcial |
| `removal-deadline-monitor` | Prazos remoção negativação | `SUPABASE_SERVICE_ROLE_KEY` | Registros negativação | **CR** | Sim | Parcial |
| `monthly-commission-report` | Comissões mensais | `SUPABASE_SERVICE_ROLE_KEY` | Comissões / carteiras | **CR** + manual JWT | Sim | Parcial |
| `idempotency-cleanup` | Limpa chaves idempotência | `SUPABASE_SERVICE_ROLE_KEY` | `idempotency_keys` | **CR** | Sim | Parcial |
| `rate-limit-cleanup` | Limpa rate limit | `SUPABASE_SERVICE_ROLE_KEY` | Buckets rate limit | **CR** | Sim | Parcial |
| `calculate-commission` | Cálculo comissão | `SUPABASE_SERVICE_ROLE_KEY` | Comissões | FE / interno | Sim | Parcial |
| `check-plan-limits` | Limites de plano | `SUPABASE_SERVICE_ROLE_KEY` | Planos / uso | FE / interno | Sim | Parcial |
| `check-channel-optout` | Opt-out canal | `SUPABASE_SERVICE_ROLE_KEY` | Opt-outs | Interno | Sim | Parcial |
| `check-debtor-restrictions` | Restrições LGPD | `SUPABASE_SERVICE_ROLE_KEY` | `debtor_restrictions` | Interno | Sim | Parcial |
| `check-negativation-eligibility` | Elegibilidade negativação | `SUPABASE_SERVICE_ROLE_KEY` | Casos / configs | `useNegativation` | Sim | Parcial |
| `submit-negativation` / `submit-protest` | Envio negativação/protesto (mock em staging) | `APP_ENV` | Registros provedor | `useNegativation` | Sim | Parcial |
| `calculate-boleto-charges` | Cálculo encargos boleto | `SUPABASE_SERVICE_ROLE_KEY` | Boletos | Interno | Sim | Parcial |
| `calculate-recovery-score` | Score recuperação | `SUPABASE_SERVICE_ROLE_KEY` | Casos | Interno | Sim | Parcial |
| `create-notification` | Cria notificação | `SUPABASE_SERVICE_ROLE_KEY` | `notifications` | Interno | Sim | Parcial |
| `create-delivery-proof` | Prova de entrega | `SUPABASE_SERVICE_ROLE_KEY` | Provas | Interno | Sim | Parcial |
| `cancel-agreement` | Cancela acordo + notifica | `SUPABASE_SERVICE_ROLE_KEY`, `INTERNAL_EDGE_SECRET` | `signed_agreements`, chama `send-message` | Interno / FE | Sim | Parcial |
| `generate-report` | Relatórios exportáveis | `SUPABASE_SERVICE_ROLE_KEY` | Dados agregados | `EnhancedReportsPage` | Sim | Parcial |
| `initiate-renegotiation` | Renegociação estruturada | `SUPABASE_SERVICE_ROLE_KEY` | `negotiation_agreements`, `neg_installments`, trilhas | `RenegotiationPage` | Sim | Parcial |
| `reactivate-ai-session` | Reativa sessão IA | `SUPABASE_SERVICE_ROLE_KEY` | `profiles`, `ai_sessions`, `audit_logs` | FE | Sim | Parcial |
| `update-debtor-memory` | Atualiza memória de IA | `SUPABASE_SERVICE_ROLE_KEY` | `ai_sessions`, `ai_debtor_memory`, `ai_offer_history`, … | Interno | Sim | Parcial |
| `audit-logger` | Grava auditoria | `SUPABASE_SERVICE_ROLE_KEY` | `audit_logs` | `useAuditLogs` | Sim | Parcial |
| `health-check` | Verifica presença de secrets | n/a (boolean flags) | nenhuma persistida | Monitoramento | Sim | Parcial |
| `validate-payment-proof` | Já listado | | | | | |

*(Funções com padrão similar não duplicadas na tabela quando o nome é autoexplicativo e o grep de `.from(` confirma o domínio.)*

---

## 3. FRONTEND — ROTAS (`App.tsx`)

**Contagem:** aproximadamente **75 rotas** com `element` útil + redirects (`/carteiras`, `/settings/auto-dispatch`) + `*` — **não bate com “72” exato**; a fonte da verdade é `src/App.tsx`.

**Suspense / loading global:** `lazy()` + `<Suspense fallback={<PageLoader />}>` envolve todas as rotas protegidas — **loading inicial de rota: sim**.

**Estados empty/error por página:** **não mapeados arquivo a arquivo** (exigiriam leitura individual de ~85 páginas em `src/pages/`). Muitas páginas usam hooks compartilhados (`useCaseData`, `useNegotiation`, etc.) que centralizam fetch.

### Tabela resumida (rota → componente → edge diretas + tabelas Supabase observadas no arquivo da página)

| Rota (URL) | Componente | Edge functions (invocação direta no page/hook usado na rota) | Tabelas `.from(` vistas no `.tsx` da página (grep) | Loading / empty / error |
|------------|------------|----------------------------------------------------------------|-----------------------------------------------------|-------------------------|
| `/login` | `LoginPage` | — | — | Não auditado página |
| `/reset-password` | `ResetPasswordPage` | — | — | Não auditado página |
| `/portal` | `DebtorPortalPage` | `portal-authenticate` (fetch) | — | Não auditado página |
| `/docs/api` | `ApiDocsPage` | (documentação) | — | N/A |
| `/` | `Dashboard` | — | *(via hooks)* | Não auditado página |
| `/operational` | `OperationalDashboardPage` | — | — | Não auditado página |
| `/inbox` | `InboxPage` | — | — | Não auditado página |
| `/portfolios` | `PortfoliosPage` | — | `client_portfolios` | Não auditado página |
| `/portfolios/:id` | `PortfolioDetailPage` | — | `collection_cases`, `client_portfolios` | Não auditado página |
| `/cases` | `CasesPage` | — | *(hooks)* | Não auditado página |
| `/cases/kanban` | `CasesKanbanPage` | — | *(hooks)* | Não auditado página |
| `/cases/new` | `ManualCasePage` | — | `client_portfolios`, `profiles`, `debtors`, `debts`, `collection_cases`, `audit_logs` | Não auditado página |
| `/cases/:id` | `CaseDetailPage` | — | *(hooks + componentes)* | Não auditado página |
| `/cases/:id/negotiation` | `NegotiationDetailPage` | `negotiation-engine` via `useNegotiation` | *(hooks)* | Não auditado página |
| `/cases/:id/renegotiation` | `RenegotiationPage` | `initiate-renegotiation` | `collection_cases`, `negotiation_agreements`, `neg_installments` | Não auditado página |
| `/debtors` | `DebtorsPage` | — | *(hooks)* | Não auditado página |
| `/debtors/:id` | `DebtorDetailPage` | — | `debtors`, `debts`, `collection_cases`, `client_portfolios`, `profiles`, `case_contacts`, `audit_logs` | Não auditado página |
| `/debts` | `DebtsPage` | — | `client_portfolios`, `debts` | Não auditado página |
| `/contacts` | `ContactsPage` (lazy `PlaceholderPages`) | — | — | Não auditado página |
| `/negotiations` | `NegotiationsPage` | `negotiation-engine` via hook | *(hooks)* | Não auditado página |
| `/agreements` | `AgreementsPage` | `generate-agreement` | `signed_agreements`, `collection_cases` | Não auditado página |
| `/agreements/:id` | `AgreementReviewPage` | `send-to-zapsign` | *(hooks)* | Não auditado página |
| `/promises` | `PromisesFullPage` | — | *(hooks)* | Não auditado página |
| `/signed-agreements` | `SignedAgreementsPage` | — | *(hooks)* | Não auditado página |
| `/approval-queue` | `ApprovalQueuePage` | `send-to-zapsign` (fetch direto) | `signed_agreements` | Não auditado página |
| `/auto-billing` | `AutoBillingPage` | — | *(hooks)* | Não auditado página |
| `/boletos` | `BoletosPage` | `boleto-engine` via `useBoletos` | *(hooks)* | Não auditado página |
| `/documents` … | `DocumentHistoryPage` etc. | `document-engine` via `useDocuments` | *(hooks)* | Não auditado página |
| `/approvals` | `ApprovalsPage` | `approval-engine` via `useApprovals` | *(hooks)* | Não auditado página |
| `/audit` | `AuditPage` | — | *(hooks)* | Não auditado página |
| `/reports` | `EnhancedReportsPage` | `generate-report` | — | Não auditado página |
| `/import` | `ImportPage` | — | `import_batches` | Não auditado página |
| `/import/wizard` | `ImportWizardPage` | `api-import-cases` | `client_portfolios` | Não auditado página |
| `/import/parcelas` | `ImportParcelasPage` | `api-import-cases` | `client_portfolios` | Não auditado página |
| `/mass-dispatch` | `MassDispatchPage` | `send-message` | `client_portfolios`, `message_templates`, `mass_dispatch_campaigns`, `collection_cases`, `mass_dispatch_logs` | Não auditado página |
| `/ai-config` | `AgentConfigPage` | `ai-agent` via `JuliaDispatchModal` / config | *(hooks)* | Não auditado página |
| `/ai-test` | `AITestPage` | `ai-agent` (fetch) | `collection_cases`, `ai_handoff_summaries`, `ai_sessions` | Não auditado página |
| `/settings/payments` | `PaymentSettingsPage` | `save-payment-credentials`, `integration-hub` | — | Não auditado página |
| `/settings/zapsign` | `ZapSignSettingsPage` | `save-payment-credentials`, `integration-hub` | — | Não auditado página |
| `/settings/claude` | `ClaudeSettingsPage` | `save-payment-credentials` | — | Não auditado página |
| `/finance/reconciliation` | `ReconciliationPage` | `parse-bank-file` | `bank_reconciliation_items` | Não auditado página |
| `/admin/api-keys` | `ApiKeysPage` | (doc `api-import-cases`) | — | N/A |
| `/negativation` | `NegativationProtestPage` | `check-negativation-eligibility`, `submit-negativation`, `submit-protest` via `useNegativation` | — | Não auditado página |
| `/negativation/config` | `NegativationConfigPage` | — | `negativation_configs`, `protest_configs` | Não auditado página |
| `/voip` / `/voip/config` | `VoIPDashboardPage`, `VoIPConfigPage` | `initiate-call`, `register-post-call`, `create-dialing-queue` via `useVoIP` | `voip_configs` | Não auditado página |
| `/notifications` | `NotificationsPage` | — | `notifications` | Não auditado página |
| `/compliance/restrictions` | `RestrictionsPage` | — | `debtor_restrictions` | Não auditado página |
| `/compliance/lgpd` | `LGPDCompliancePage` | — | `debtors`, `debts`, `report_exports` | Não auditado página |
| `/onboarding` | `OnboardingPage` | — | `client_portfolios`, `import_batches`, `collection_cases`, `signed_agreements` | Não auditado página |
| `/settings/auto-charge` | `AutoChargeConfigPage` | — | `tenant_auto_charge_config`, `audit_logs`, `asaas_payments` | Não auditado página |
| Demais rotas (`/settings`, `/users`, `/integrations`, `/admin/*`, `/team/*`, `/finance/commissions`, etc.) | Páginas correspondentes | Sem `invoke` direto no grep global (podem usar apenas Supabase client) | Ver implementação da página | Não auditado página |

**Hooks que chamam edge (impactam várias rotas):** `useAIAgent`, `useApprovals`, `useBoletos`, `useCaseCharges`, `useDocuments`, `useIntegrations`, `useNegotiation`, `useNegativation`, `useVoIP`, `useWhatsApp`, `useAuditLogs`.

---

## 4. BANCO DE DADOS — TABELAS CRÍTICAS

Evidência: migrations iniciais + endurecimento RLS + índices de performance.

### `debtors`
- **Colunas principais:** `id`, `tenant_id`, `name`, `document_type`, `document_number`, `phone_primary`, `phone_secondary`, endereço, `lgpd_opt_out`, `deleted_at`, timestamps.  
- **RLS:** Sim (`ENABLE ROW LEVEL SECURITY` em `20260326230225_…`; políticas tenant em `20260330210000_rls_hardening_cases_debtors.sql`).  
- **Índices:** `idx_debtors_document`, `idx_debtors_tenant`; telefone parcial `idx_debtors_phone_primary` / `secondary` (`20260328172504_…`); único ativo `(tenant_id, document_number)` (`20260401103000_…`).  
- **Triggers:** diversos em migrations posteriores (ex.: cancelamento automações ligadas a casos — indireto via FK).

### `collection_cases`
- **Colunas principais:** `id`, `tenant_id`, `debtor_id`, `portfolio_id`, `stage`, `assigned_to`, `total_debt`, `last_contact_at`, `deleted_at`, …  
- **RLS:** Sim (hardening `20260330210000_…`).  
- **Índices:** `debtor_id`; compostos tenant/stage (`20260330220000_performance_indexes.sql`); `portfolio_id` + `stage` / `last_contact_at`.  
- **Triggers:** `trg_cancel_automations_on_close` (`AFTER UPDATE` → `fn_cancel_automations_on_case_close`) em `20260327012955_…` (e correções enum em migrations `20260404*`).

### `debts`
- **Colunas principais:** `id`, `tenant_id`, `debtor_id`, `portfolio_id`, valores, `due_date`, `days_overdue`, `status`, `deleted_at`, …  
- **RLS:** Sim (mesma migration base + hardening).  
- **Índices:** `idx_debts_debtor`, `idx_debts_status`; adicionais em migrations de performance (`20260403120000_…` menciona `tenant_id, portfolio_id`).  
- **Triggers:** atualização `days_overdue` / juros via jobs (`overdue-handler` + RPC — ver função).

### `ai_sessions`
- **Colunas principais:** `id`, `tenant_id`, `case_id`, `channel`, `status`, `total_turns`, `turns_without_progress`, fases (`negotiation_phase` / `current_phase` adicionados em migrations posteriores), …  
- **RLS:** Sim (política tenant em `20260326235252_…`).  
- **Índices:** `idx_ai_sessions_case`, `idx_ai_sessions_status`; único sessão ativa por caso (`idx_ai_sessions_active_case`); composto `(tenant_id, status)` (`20260329180100_…`); índices de fase (`20260328015332_…`).  
- **Triggers:** nenhum dedicado citado na migration inicial; ver triggers genéricos `fn_auto_updated_at` onde aplicável.

### `conversation_sessions`
- **Colunas principais:** `id`, `debtor_id`, `case_id`, `tenant_id`, `status`, `current_step`, `turn_count`, `locked`, `locked_at`, …  
- **RLS:** Sim (`service_role` full; `authenticated` SELECT por tenant — `20260328003814_…`).  
- **Índices:** único parcial ativo por `(debtor_id, tenant_id)`; índice `(locked, locked_at)`; adicionais `(debtor_id, status)`, `(tenant_id, status)` (`20260330090001_…`).  
- **Triggers:** `trg_conversation_sessions_updated_at` → `fn_auto_updated_at`.

### `import_batches`
- **Colunas principais:** `id`, `tenant_id`, `portfolio_id`, status de processamento, campos de rollback (`rollback_available`, `rolled_back_at`, …), reconciliação (`reconciliation_*` em `20260402140000_…`), …  
- **RLS:** Sim (política tenant `20260326232654_…`).  
- **Índices:** `idx_import_batches_tenant`.  
- **Triggers:** `trg_set_rollback_window` (`BEFORE INSERT`) — `20260327012955_…`.

### `asaas_payments`
- **Colunas principais:** `id`, `tenant_id`, `caso_id`, `acordo_id`, `devedor_id`, valores, `status`, `gateway_payment_id`, `vencimento`, `reminder_count`, …  
- **RLS:** Sim (`asaas_payments_tenant` em `20260330150000_…` / criação `20260328031300_…`).  
- **Índices:** `caso_id`, `acordo_id`, `status`, `gateway_payment_id`; compostos tenant+tipo+data (`20260330220000_…`).  
- **Triggers:** `tr_asaas_payments_updated_at` → `fn_auto_updated_at`.

### `signed_agreements`
- **Colunas principais:** `id`, `tenant_id`, `caso_id`, `devedor_id`, status ZapSign, URLs, metadados, …  
- **RLS:** Sim (`signed_agreements_tenant`).  
- **Índices:** `caso_id`, `status`; compostos por tenant+status/devedor/caso/data (`20260330150000_…`).  
- **Triggers:** `tr_signed_agreements_updated_at` → `fn_auto_updated_at`.

---

## 5. INTEGRAÇÕES EXTERNAS

| Integração | Edge functions (uso no código) | Autenticação | O que faz | Se offline |
|------------|--------------------------------|--------------|-----------|------------|
| **Z-API** | `ai-agent`, `send-whatsapp`, `send-message`, `send-payment-link`, `promise-reminder`, `scheduled-reminder` | Instance ID + token na URL; header `Client-Token` | Enviar/receber WhatsApp (envio: REST Z-API) | Devedor não recebe respostas; operador não envia; links de pagamento por WhatsApp falham |
| **Asaas** | `generate-payment`, `payment-webhook`, `send-payment-link` (indireto), `payment-reminder` | API keys por tenant em `tenant_payment_config`; webhook: header `asaas-access-token` | PIX/boleto/cobrança, confirmação de pagamento | Sem liquidação automática; webhooks perdidos até retry manual |
| **ZapSign** | `send-to-zapsign`, `zapsign-webhook` | `ZAPSIGN_API_TOKEN` / config tenant; webhook: `ZAPSIGN_WEBHOOK_TOKEN` | Assinatura eletrônica de acordos | Acordos não assinam; pipeline pós-assinatura não dispara |
| **Google Calendar** | `google-calendar` | OAuth `GOOGLE_CLIENT_ID` / `SECRET` | Evento para promessa | Sem evento no calendário (fluxo continua no CRM) |
| **OpenAI** | `ai-agent` (chat + Whisper), `validate-payment-proof` | `OPENAI_API_KEY` | Classificação, geração de resposta, transcrição áudio | Júlia sem IA (cai em fallback / erro tratado) |
| **Gemini** | *Variável presente em `ai-agent`; roteamento principal usa OpenAI no código lido* | `GEMINI_API_KEY` | Potencial futuro / ramo não evidenciado no grep | N/A até ramo ser usado |
| **Claude (Anthropic)** | `analyze-document`, PDF em `ai-agent` (`analyzePdfWithAnthropic`) | `ANTHROPIC_API_KEY` ou chave por tenant (`resolveAnthropicKey`) | Extração de dados de documentos | Upload de documento não extrai dados automaticamente |

---

## 6. CRONS ATIVOS (migrations versionadas)

Há **14 jobs** em `20260329180000_register_14_cron_jobs.sql` + **1 job adicional** `overdue-auto-charge` em `20260330200000_tenant_auto_charge_config.sql` → **15** agendamentos documentados no repositório (todos POST com `Authorization: Bearer current_setting('app.settings.service_role_key')`).

| # | Nome (job) | Schedule (cron) | Edge function | Função resumida |
|---|------------|-----------------|---------------|-----------------|
| 1 | `boleto-cron` | `*/30 * * * *` | `boleto-cron` | Rotinas de boleto / atraso |
| 2 | `promise-breach-check` | `0 */2 * * *` | `promise-breach-check` | Alertas D-2 / D-1 / D0 |
| 3 | `promise-reminder` | `0 12 * * *` | `promise-reminder` | Lembretes de promessa (12:00 UTC) |
| 4 | `payment-reminder` | `0 13 * * 1-5` | `payment-reminder` | Lembretes pagamento (dias úteis) |
| 5 | `overdue-handler` | `0 11 * * 1-5` | `overdue-handler` | Atualização dívidas vencidas + notificações |
| 6 | `daily-ai-report` | `0 2 * * *` | `daily-ai-report` | Relatório IA |
| 7 | `daily-productivity-snapshot` | `0 1 * * *` | `daily-productivity-snapshot` | Snapshot produtividade |
| 8 | `daily-usage-metrics` | `30 2 * * *` | `daily-usage-metrics` | Métricas uso |
| 9 | `idempotency-cleanup` | `*/15 * * * *` | `idempotency-cleanup` | Limpeza idempotência |
| 10 | `rate-limit-cleanup` | `*/10 * * * *` | `rate-limit-cleanup` | Limpeza rate limit |
| 11 | `sla-monitor` | `15 * * * *` | `sla-monitor` | SLA horário |
| 12 | `cron-health-monitor` | `5,35 * * * *` | `cron-health-monitor` | Saúde dos crons |
| 13 | `removal-deadline-monitor` | `0 10 * * 1-5` | `removal-deadline-monitor` | Prazos remoção |
| 14 | `monthly-commission-report` | `0 9 1 * *` | `monthly-commission-report` | Comissões mensais |
| 15 | `overdue-auto-charge` | `0 12 * * 1-5` | `overdue-auto-charge` | Auto cobrança PIX por tenant (quando ativo) |

**Ausente no SQL versionado:** agendamento para `process-message-queue` (fila de mensagens).

---

## 7. PROBLEMAS ENCONTRADOS

| Arquivo | Linha (aprox.) | Descrição | Impacto | Correção sugerida |
|---------|----------------|-----------|---------|-------------------|
| `supabase/functions/enqueue-inbound-message/index.ts` | 71–74 | `sb.functions.invoke("process-message-queue", …)` **sem await** | Mensagem pode ficar em `pending` até outro gatilho; latência imprevisível | `await sb.functions.invoke(...)` ou fila assíncrona confiável (cron dedicado) |
| `supabase/functions/ai-agent/index.ts` | 1834–1840 | Resposta **500** em falha de insert em `idempotency_keys` | Z-API pode retentar agressivamente ou marcar falha no painel | Padronizar **200** com corpo `{ ignored/retry }` para webhooks (como outros ramos) |
| `supabase/functions/ai-agent/index.ts` | — | `GEMINI_API_KEY` declarada; fluxo principal usa **OpenAI** | Documentação operacional desatualizada; custo/provedor inesperado | Alinhar docs (`CLAUDE.md`) ao código **ou** implementar roteamento Gemini de fato |
| `supabase/migrations` vs runtime | — | `process-message-queue` **não** aparece em `cron.schedule` | Dependência de invoke best-effort ou config manual fora do repo | Adicionar cron ou tornar `await invoke` obrigatório |
| `src/App.tsx` + páginas | — | Muitas rotas dependem de hooks sem inventário de `.from(` na própria página | Auditoria de dados por rota incompleta sem ler cada hook | Gerar relatório automático (script) mapeando `useQuery`/`supabase.from` por rota |
| `supabase/functions/_shared/guardrails.ts` | 307–308 | Catch global retorna **200** com `code: 500` | Clientes HTTP que só checam `ok` podem tratar erro como sucesso | Documentar contrato; opcionalmente usar status 5xx para funções internas apenas |

---

## 8. ESTADO DE PRONTIDÃO

### O sistema consegue processar uma negociação completa ponta a ponta hoje?

**Parcial — com ressalvas.**

- **Sim** no desenho: WhatsApp → `ai-agent` → sessão em `ai_sessions` / `conversation_sessions` → interações em `case_interactions` → promessas / handoff → `generate-agreement` → ZapSign → `zapsign-webhook` → `generate-payment` → confirmação `payment-webhook` → atualização de `asaas_payments` e estágio do caso. Tudo isso existe em código.
- **Riscos práticos:** dependência de secrets (Z-API, OpenAI, Asaas, ZapSign), configuração por tenant (`tenant_payment_config`, etc.), qualidade de telefone/CPF no `debtors`, e o **invoke sem await** na fila alternativa.

### O que falta para o primeiro cliente pagante estar 100% operacional?

1. **Validação operacional única:** checklist de secrets no projeto `fpbpsemgbynkwzbcpixa` + teste de webhook Z-API apontando só para `ai-agent` (e fila, se usada).  
2. **Configuração tenant:** carteira, Asaas, ZapSign, limites de IA, opt-out LGPD.  
3. **Confiabilidade da fila:** corrigir `enqueue-inbound-message` ou cron em `process-message-queue`.  
4. **Alinhamento documentação ↔ código** (Gemini vs OpenAI) para evitar suporte/debug errado.  
5. **Teste ponta a ponta em staging:** um caso real de `collection_cases` com `debts`, número WhatsApp válido, assinatura e pagamento sandbox Asaas.

### Pendências ordenadas por impacto

1. **Garantir entrega confiável de mensagens inbound** (await/cron `process-message-queue`).  
2. **Padronizar respostas de webhook** (evitar 500 em `ai-agent` idempotência).  
3. **Onboarding de credenciais** por tenant (Asaas + ZapSign + Z-API).  
4. **Monitoramento** (`health-check`, `cron-health-monitor`, logs `integration_logs`).  
5. **Documentação do provedor de IA** efetivo (OpenAI hoje).  
6. **Hardening de UX** (estados vazio/erro consistentes nas páginas operacionais — não auditado em profundidade).

---

*Documento gerado a partir do estado do repositório local na data indicada.*
