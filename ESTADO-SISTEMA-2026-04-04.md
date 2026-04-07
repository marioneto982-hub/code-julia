# ESTADO DO SISTEMA — RecuperaCRM
**Data:** 04/04/2026
**Projeto Supabase:** fpbpsemgbynkwzbcpixa
**Frontend:** https://www.recuperacrm.com.br (Vercel)
**Repo:** marioneto982-hub/recuperacrm (branch main)

---

## 1. EDGE FUNCTIONS — STATUS (65 no codigo / 37 deployadas)

### DEPLOYED E FUNCIONAIS (37)

| # | Funcao | Status | Notas |
|---|--------|--------|-------|
| 1 | ai-agent | ✅ FUNCIONAL | v57. Webhook Z-API, Julia IA, OpenAI GPT-4o + Whisper. 3 BUG-IA fixados no codigo |
| 2 | send-whatsapp | ✅ FUNCIONAL | v19. Envio texto Z-API com validacao de usuario |
| 3 | health-check | ✅ FUNCIONAL | v21. Verifica secrets criticos |
| 4 | dashboard-metrics | ✅ FUNCIONAL | v21. Agrega KPIs server-side |
| 5 | create-dialing-queue | ✅ FUNCIONAL | v18. Fila de discagem VoIP |
| 6 | document-engine | ✅ FUNCIONAL | v17. Motor de documentos |
| 7 | generate-report | ✅ FUNCIONAL | v17. 6 tipos de relatorio |
| 8 | initiate-call | ✅ FUNCIONAL | v17. Inicia chamada VoIP |
| 9 | initiate-renegotiation | ✅ FUNCIONAL | v17. Inicia renegociacao |
| 10 | monthly-commission-report | ✅ FUNCIONAL | v17. Relatorio mensal comissoes |
| 11 | parse-bank-file | ✅ FUNCIONAL | v17. Importa retorno bancario |
| 12 | reactivate-ai-session | ✅ FUNCIONAL | v17. Reativa sessao IA |
| 13 | register-post-call | ✅ FUNCIONAL | v17. Registro pos-chamada |
| 14 | rollback-import-batch | ✅ FUNCIONAL | v19. Rollback importacao |
| 15 | api-import-cases | ✅ FUNCIONAL | v38. Importacao wizard/parcelas/API keys |
| 16 | overdue-handler | ✅ FUNCIONAL | v19. Juros dividas vencidas (cron diario) |
| 17 | daily-usage-metrics | ✅ FUNCIONAL | v16. Metricas diarias de uso |
| 18 | check-plan-limits | ✅ FUNCIONAL | v16. Verifica limites do plano |
| 19 | send-to-zapsign | ✅ FUNCIONAL | v28. Envia doc para assinatura ZapSign |
| 20 | generate-payment | ✅ FUNCIONAL | v21. Gera cobranca PIX/Asaas |
| 21 | overdue-auto-charge | ✅ FUNCIONAL | v17. Auto-cobranca PIX configuravel por tenant |
| 22 | integration-hub | ✅ FUNCIONAL | v10. Hub integracao + test_asaas (deploy hoje) |
| 23 | emit-case-charge | ✅ FUNCIONAL | v16. Emite cobranca de caso com PIX |
| 24 | save-payment-credentials | ✅ FUNCIONAL | v12. Salva credenciais cifradas (Asaas/ZapSign/IA) |
| 25 | payment-reminder | ✅ FUNCIONAL | v8. Lembrete de pagamento (cron diario) |
| 26 | payment-webhook | ✅ FUNCIONAL | v13. Webhook Asaas: idempotencia + atualiza pagamentos |
| 27 | zapsign-webhook | ✅ FUNCIONAL | v16. Webhook ZapSign: doc_signed -> acordo_firmado |
| 28 | generate-agreement | ✅ FUNCIONAL | v20. Gera acordo (texto/PDF) |
| 29 | send-payment-link | ✅ FUNCIONAL | v10. Dispara link cobranca via Z-API |
| 30 | send-message | ✅ FUNCIONAL | v7. Mensagens outbound (campanhas/limites) |
| 31 | cancel-agreement | ✅ FUNCIONAL | v8. Revoga documentos ZapSign |
| 32 | validate-payment-proof | ✅ FUNCIONAL | v7. Valida comprovante via OpenAI |
| 33 | update-debtor-memory | ✅ FUNCIONAL | v5. Atualiza memoria IA do devedor |
| 34 | portal-authenticate | ✅ FUNCIONAL | v5. Login portal do devedor |
| 35 | enqueue-inbound-message | ✅ FUNCIONAL | v1. Enfileira inbound na message_queue |

### DEPLOYED MAS LEGADO (2 — sem codigo no repo)

| # | Funcao | Status | Notas |
|---|--------|--------|-------|
| 36 | debug-env | ⚠️ LEGADO | v31. Deployed mas sem codigo local. Util para debug, pode ser removida |
| 37 | admin-save-zapsign-token | ⚠️ LEGADO | v10. Deployed mas sem codigo local. Substituida por save-payment-credentials |

### NAO DEPLOYED — CHAMADAS POR CRON (12) — CRITICO!

Estas funcoes existem no codigo, estao agendadas via pg_cron, mas **NAO estao deployadas**.
O cron chama a URL mas recebe 404.

| # | Funcao | Cron Schedule | Impacto |
|---|--------|---------------|---------|
| 1 | boleto-cron | `*/30 * * * *` (cada 30min) | ❌ **CRITICO** — boletos vencidos nao sao detectados |
| 2 | promise-breach-check | `0 */2 * * *` (cada 2h) | ❌ **CRITICO** — alertas D-2/D-1/D-day nao disparam |
| 3 | promise-reminder | `0 12 * * *` (09:00 BRT) | ❌ **CRITICO** — lembretes WhatsApp de promessa nao enviam |
| 4 | idempotency-cleanup | `*/15 * * * *` (cada 15min) | ❌ **ALTO** — tabela idempotency_keys cresce infinitamente |
| 5 | rate-limit-cleanup | `*/10 * * * *` (cada 10min) | ❌ **ALTO** — rate_limit_buckets nao expiram |
| 6 | cron-health-monitor | `5,35 * * * *` (cada 30min) | ❌ **ALTO** — monitoramento cego, nenhum cron e observado |
| 7 | sla-monitor | `15 * * * *` (cada hora) | ⚠️ MEDIO — violacoes SLA nao detectadas |
| 8 | daily-ai-report | `0 2 * * *` (23:00 BRT) | ⚠️ MEDIO — relatorio IA nao gerado |
| 9 | daily-productivity-snapshot | `0 1 * * *` (22:00 BRT) | ⚠️ MEDIO — snapshot produtividade nao gerado |
| 10 | removal-deadline-monitor | `0 10 * * 1-5` (07:00 BRT) | ⚠️ MEDIO — prazos de remocao nao monitorados |
| 11 | process-message-queue | `*/2 * * * *` (cada 2min) | ❌ **CRITICO** — fila de mensagens nao drena |
| 12 | monthly-commission-report | `0 9 1 * *` (dia 1, 06:00 BRT) | ⚠️ BAIXO — proximo disparo: 01/05 |

### NAO DEPLOYED — ON-DEMAND (18) — nao urgentes

Estas funcoes sao chamadas sob demanda pelo frontend ou outras EFs.
Funcionam quando chamadas diretamente, mas **nao respondem** se invocadas via fetch.

| # | Funcao | Chamada por | Status |
|---|--------|-------------|--------|
| 1 | analyze-document | FE (fluxo documentos) | ❌ QUEBRADA — Claude nao analisa docs |
| 2 | approval-engine | FE (useApprovals) | ❌ QUEBRADA — aprovacoes nao funcionam |
| 3 | audit-logger | EF (guardrails.ts) | ⚠️ PARCIAL — fallback local em guardrails |
| 4 | boleto-engine | FE (useBoletos) | ❌ QUEBRADA — operacoes boleto falham |
| 5 | calculate-boleto-charges | FE (calculo juros) | ❌ QUEBRADA |
| 6 | calculate-commission | FE (comissoes) | ❌ QUEBRADA |
| 7 | calculate-recovery-score | FE (score) | ❌ QUEBRADA |
| 8 | check-channel-optout | EF (ai-agent) | ⚠️ PARCIAL — ai-agent pode ter fallback |
| 9 | check-debtor-restrictions | EF (portal) | ⚠️ PARCIAL |
| 10 | check-negativation-eligibility | FE (negativacao) | ❌ QUEBRADA |
| 11 | create-delivery-proof | FE (comprovantes) | ❌ QUEBRADA |
| 12 | create-notification | EF (varios) | ⚠️ PARCIAL — notificacoes nao chegam |
| 13 | google-calendar | EF (ai-agent) | ❌ QUEBRADA — promessas nao criam evento |
| 14 | negotiation-engine | FE (useNegotiation) | ❌ QUEBRADA — motor negociacao inoperante |
| 15 | scheduled-reminder | FE (lembretes) | ❌ QUEBRADA |
| 16 | submit-negativation | FE (negativacao) | ❌ QUEBRADA |
| 17 | submit-protest | FE (protesto) | ❌ QUEBRADA |
| 18 | voip-webhook | Provedor VoIP (WH) | 🔇 INATIVA — sem provedor VoIP configurado |
| 19 | deliver-outbound-webhook | FE/manual | 🔇 INATIVA — webhooks outbound nao configurados |
| 20 | create-dialing-queue | FE (VoIP) | ✅ DEPLOYED (ja listada acima) |

---

## 2. DASHBOARDS — DADOS REAIS OU MOCK?

| Pagina | Rota | Dados | Tabelas/RPCs | Mock? |
|--------|------|-------|--------------|-------|
| Dashboard Executivo | `/` | ✅ REAL | RPC `list_executive_portfolio_cards`, `collection_cases`, `debts`, `case_agreements`, `case_promises`, `boletos`, `client_portfolios` | Nenhum mock |
| Dashboard Operacional | `/operational` | ✅ REAL | `case_promises`, `boletos`, `approval_requests_v2`, `case_tasks`, `collection_cases` | Nenhum mock |
| Inbox | `/inbox` | ✅ REAL | `collection_cases`, `case_interactions`, `debtors`, `client_portfolios` | Nenhum mock |
| Casos | `/cases` | ✅ REAL | RPC `get_casos_agrupados` | Nenhum mock |
| Devedores | `/debtors` | ✅ REAL | RPC `list_debtors_with_debt_totals` | Nenhum mock |
| Acordos | `/agreements` | ⚠️ QUASE REAL | `signed_agreements`, `case_agreements`, `debtors` | **Hardcoded test**: `valor_total:1000, num_parcelas:4` no generateMutation (linha ~98) |
| Relatorios | `/reports` | ✅ REAL | EF `generate-report` (6 tipos) | Nenhum mock |
| Config Pagamentos | `/settings/payments` | ✅ REAL | `tenant_payment_config`, EF `integration-hub` | Nenhum mock |

**Resumo:** 7/8 paginas 100% dados reais. Acordos tem 1 payload de teste hardcoded.

---

## 3. INTEGRACOES — STATUS ATUAL

| Integracao | Status | Detalhes |
|------------|--------|----------|
| Z-API / WhatsApp | ✅ FUNCIONAL | `send-whatsapp` + `ai-agent` fazem chamadas reais. Secrets: `ZAPI_INSTANCE_ID`, `ZAPI_TOKEN`, `ZAPI_CLIENT_TOKEN` configurados |
| Asaas PIX | ✅ FUNCIONAL | `generate-payment`, `emit-case-charge`, `payment-webhook`. API keys cifradas em `tenant_payment_config`. Sandbox e producao. `test_asaas` adicionado hoje |
| ZapSign | ✅ FUNCIONAL | `send-to-zapsign`, `zapsign-webhook`, `cancel-agreement`. Token cifrado em `tenant_zapsign_config`. Gera PDF via pdf-lib, 2 signatarios |
| Google Calendar | ⚠️ PARCIAL | Codigo existe (`google-calendar/index.ts`), OAuth implementado, mas **funcao NAO deployada**. Promessas do ai-agent tentam criar evento e falham silenciosamente |
| OpenAI / Julia IA | ✅ FUNCIONAL | `ai-agent` usa GPT-4o-mini (default) e GPT-4o (premium). `OPENAI_API_KEY` configurada. Classificacao + negociacao + geraracao de resposta |
| Claude / Documentos | ⚠️ PARCIAL | `analyze-document` existe mas **NAO esta deployada**. `_shared/anthropic-key.ts` resolve key tenant ou global. `ANTHROPIC_API_KEY` configurada. Funciona se deployar |
| Whisper / Audio | ✅ FUNCIONAL | Integrado no `ai-agent` (transcribeAudio). `OPENAI_API_KEY` compartilhada. Suporta WAV/MP3 |

---

## 4. CRONS — 16 AGENDADOS

| # | Job | Schedule | Funcao | Deployed? | Status Real |
|---|-----|----------|--------|-----------|-------------|
| 1 | boleto-cron | `*/30 * * * *` | boleto-cron | ❌ NAO | ❌ 404 silencioso |
| 2 | promise-breach-check | `0 */2 * * *` | promise-breach-check | ❌ NAO | ❌ 404 silencioso |
| 3 | promise-reminder | `0 12 * * *` | promise-reminder | ❌ NAO | ❌ 404 silencioso |
| 4 | payment-reminder | `0 13 * * 1-5` | payment-reminder | ✅ SIM | ✅ Funcional |
| 5 | overdue-handler | `0 11 * * 1-5` | overdue-handler | ✅ SIM | ✅ Funcional |
| 6 | daily-ai-report | `0 2 * * *` | daily-ai-report | ❌ NAO | ❌ 404 silencioso |
| 7 | daily-productivity-snapshot | `0 1 * * *` | daily-productivity-snapshot | ❌ NAO | ❌ 404 silencioso |
| 8 | daily-usage-metrics | `30 2 * * *` | daily-usage-metrics | ✅ SIM | ✅ Funcional |
| 9 | idempotency-cleanup | `*/15 * * * *` | idempotency-cleanup | ❌ NAO | ❌ 404 silencioso |
| 10 | rate-limit-cleanup | `*/10 * * * *` | rate-limit-cleanup | ❌ NAO | ❌ 404 silencioso |
| 11 | sla-monitor | `15 * * * *` | sla-monitor | ❌ NAO | ❌ 404 silencioso |
| 12 | cron-health-monitor | `5,35 * * * *` | cron-health-monitor | ❌ NAO | ❌ 404 silencioso |
| 13 | removal-deadline-monitor | `0 10 * * 1-5` | removal-deadline-monitor | ❌ NAO | ❌ 404 silencioso |
| 14 | monthly-commission-report | `0 9 1 * *` | monthly-commission-report | ✅ SIM | ✅ Funcional |
| 15 | overdue-auto-charge | `0 12 * * 1-5` | overdue-auto-charge | ✅ SIM | ✅ Funcional |
| 16 | process-message-queue | `*/2 * * * *` | process-message-queue | ❌ NAO | ❌ 404 silencioso |

**Resultado: 5 de 16 crons funcionam. 11 crons disparam contra funcoes nao deployadas (404).**

---

## 5. O QUE ESTA DESCONECTADO

### 5.1 Funcoes com Cron mas sem Deploy (URGENTE)
- `boleto-cron`, `promise-breach-check`, `promise-reminder`, `idempotency-cleanup`, `rate-limit-cleanup`, `cron-health-monitor`, `sla-monitor`, `daily-ai-report`, `daily-productivity-snapshot`, `removal-deadline-monitor`, `process-message-queue`
- **Impacto:** Boletos nao vencem, promessas nao sao cobradas, fila IA nao drena, lixo se acumula

### 5.2 Funcoes On-Demand sem Deploy
- `analyze-document` — Claude nao analisa documentos
- `approval-engine` — Aprovacoes quebradas
- `negotiation-engine` — Motor de negociacao inoperante
- `boleto-engine` — Operacoes boleto
- `calculate-boleto-charges`, `calculate-commission`, `calculate-recovery-score`
- `google-calendar` — Eventos de promessa nao criados
- `check-channel-optout`, `check-debtor-restrictions`, `check-negativation-eligibility`
- `create-notification`, `create-delivery-proof`
- `scheduled-reminder`, `submit-negativation`, `submit-protest`

### 5.3 Deployed sem Codigo (Legado — pode remover)
- `debug-env` — funcao de debug, sem codigo local
- `admin-save-zapsign-token` — substituida por `save-payment-credentials`

### 5.4 Codigo Morto no Frontend
- `src/pages/ReportsPage.tsx` — deprecated, substituido por EnhancedReportsPage
- `src/components/cases/CaseNegativation.tsx` — deprecated
- `src/components/auth/PermissionGuard.tsx` — substituido por ProtectedRoute
- `src/components/agreements/ContractPreviewModal.tsx` — deprecated
- `src/hooks/useNotifications.ts` — nao usado
- `src/hooks/useCursorPagination.ts` — nao usado

### 5.5 Dados Hardcoded
- `AgreementsPage.tsx` linha ~98: `valor_total:1000, num_parcelas:4, valor_parcela:250` — payload de teste no generateMutation

---

## 6. PROXIMOS PASSOS PRIORITARIOS

### P0 — CRITICO (fazer agora)
| # | Acao | Impacto | Comando |
|---|------|---------|---------|
| 1 | Deploy das 11 funcoes cron | 11 crons param de dar 404 | `npx supabase functions deploy boleto-cron promise-breach-check promise-reminder idempotency-cleanup rate-limit-cleanup cron-health-monitor sla-monitor daily-ai-report daily-productivity-snapshot removal-deadline-monitor process-message-queue --no-verify-jwt --project-ref fpbpsemgbynkwzbcpixa` |
| 2 | Deploy analyze-document | Claude volta a analisar documentos | `npx supabase functions deploy analyze-document --no-verify-jwt --project-ref fpbpsemgbynkwzbcpixa` |
| 3 | Deploy approval-engine | Aprovacoes voltam a funcionar | `npx supabase functions deploy approval-engine --no-verify-jwt --project-ref fpbpsemgbynkwzbcpixa` |
| 4 | Deploy negotiation-engine | Motor de negociacao volta | `npx supabase functions deploy negotiation-engine --no-verify-jwt --project-ref fpbpsemgbynkwzbcpixa` |

### P1 — ALTO (esta semana)
| # | Acao | Impacto |
|---|------|---------|
| 5 | Deploy google-calendar | Promessas criam eventos no Google Calendar |
| 6 | Deploy boleto-engine + calculate-boleto-charges | Operacoes de boleto funcionam |
| 7 | Deploy create-notification | Sistema de notificacoes ativo |
| 8 | Deploy check-channel-optout | Opt-out de canal respeitado |
| 9 | Fix payload hardcoded em AgreementsPage.tsx | Acordos usam valores reais |
| 10 | Deploy calculate-commission + calculate-recovery-score | Metricas de comissao e score |

### P2 — MEDIO (proximas 2 semanas)
| # | Acao | Impacto |
|---|------|---------|
| 11 | Deploy submit-negativation + submit-protest | Negativacao e protesto |
| 12 | Deploy check-debtor-restrictions + check-negativation-eligibility | Validacoes juridicas |
| 13 | Deploy create-delivery-proof + scheduled-reminder | Comprovantes e lembretes |
| 14 | Remover funcoes legado do Supabase (debug-env, admin-save-zapsign-token) | Limpeza |
| 15 | Remover codigo morto do frontend (6 arquivos deprecated) | Limpeza |

### P3 — BAIXO (quando possivel)
| # | Acao | Impacto |
|---|------|---------|
| 16 | Deploy voip-webhook + deliver-outbound-webhook | Infra futura VoIP/webhooks |
| 17 | Implementar Supabase Realtime nos dashboards | Polling -> real-time |
| 18 | Remover 267 linhas comentadas do ai-agent | Limpeza de codigo |

---

## RESUMO EXECUTIVO

| Metrica | Valor |
|---------|-------|
| Edge Functions no codigo | 65 |
| Edge Functions deployadas | 37 (+ 2 legado) |
| Edge Functions NAO deployadas | 30 |
| Crons agendados | 16 |
| Crons funcionando | **5 de 16** (31%) |
| Crons com 404 | **11** |
| Dashboards com dados reais | 7/8 (87.5%) |
| Integracoes funcionais | 5/7 (Z-API, Asaas, ZapSign, OpenAI, Whisper) |
| Integracoes parciais | 2/7 (Google Calendar, Claude docs — falta deploy) |
| Codigo morto frontend | 6 arquivos |

**O sistema esta ~60% operacional.** As funcionalidades core (WhatsApp, pagamentos, assinatura) funcionam.
O gap principal sao **30 funcoes nao deployadas** — 11 delas sao crons que deveriam rodar 24/7 e estao silenciosamente falhando com 404.
