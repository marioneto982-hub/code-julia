# RecuperaCRM — Knowledge File v1.0

## 1. VISÃO ESTRATÉGICA DO PRODUTO

### Propósito
Plataforma SaaS de gestão de cobrança e recuperação de crédito, desenhada para operar carteiras antigas (aging 90d+), com governança regulatória, automação via IA e escalação híbrida para operadores humanos.

### Diferenciadores
- **Operação híbrida IA ↔ Humano** com handoff automático baseado em regras de complexidade
- **WhatsApp-first** como canal principal, com fallback para e-mail e telefone
- **Governança embarcada**: trilha de auditoria, aprovação de ações sensíveis, compliance com LGPD e CDC
- **Geração documental**: confissão de dívida, termos de acordo, boletos — tudo rastreável
- **Multi-tenant ready**: arquitetura preparada para multiempresa desde o início

### Público-alvo
- Assessorias de cobrança (terceirizadas)
- Departamentos de cobrança internos de bancos, fintechs, telecom, utilities
- Securitizadoras e fundos de investimento em crédito (FIDCs)

---

## 2. ARQUITETURA FUNCIONAL

```
┌─────────────────────────────────────────────────────┐
│                   FRONTEND (React/Vite)              │
│  Dashboard │ Carteiras │ Negociação │ Documentos     │
└──────────────────────┬──────────────────────────────┘
                       │ REST / Realtime
┌──────────────────────┴──────────────────────────────┐
│              BACKEND (Supabase / Lovable Cloud)      │
│  Auth │ RLS │ Edge Functions │ Storage │ Realtime     │
└──────┬───────────┬──────────────┬───────────────────┘
       │           │              │
  ┌────┴───┐  ┌────┴────┐   ┌────┴─────────┐
  │ WhatsApp│  │ E-mail  │   │ Gateway      │
  │ API     │  │ (SMTP/  │   │ Boletos      │
  │ (Meta/  │  │ Resend) │   │ (ex: Asaas,  │
  │ Z-API)  │  │         │   │ PagHiper)    │
  └─────────┘  └─────────┘   └──────────────┘
```

### Decisões arquiteturais
- **Tenant isolation**: coluna `tenant_id` em todas as tabelas, RLS por tenant
- **Soft delete**: todas as entidades usam `deleted_at` em vez de DELETE físico
- **Auditoria**: tabela `audit_logs` com trigger automático em todas as mutações
- **Estado de máquina**: negociações e contatos seguem máquinas de estado explícitas

---

## 3. MAPEAMENTO DE MÓDULOS

### M1 — Autenticação e Controle de Acesso
- Login por e-mail/senha
- Perfis e permissões (RBAC)
- Sessão e inatividade
- MFA (futuro)

### M2 — Gestão de Tenants (Multi-empresa)
- Cadastro de empresa (tenant)
- Configurações por tenant (logo, CNPJ, dados bancários, templates)
- Limites e planos

### M3 — Importação de Carteiras
- Upload de planilha (.xlsx, .csv)
- Mapeamento de colunas (wizard)
- Validação de dados (CPF/CNPJ, telefone, valores)
- Criação automática de devedores e dívidas
- Histórico de importações com status

### M4 — Cadastro de Devedores
- Dados pessoais (nome, CPF/CNPJ, endereço)
- Múltiplos telefones e e-mails
- Score de contato (alcançabilidade)
- Restrições de contato (horário, canal, opt-out LGPD)
- Tags e segmentação

### M5 — Gestão de Dívidas
- Vinculação devedor ↔ credor (tenant)
- Valor original, juros, multa, desconto
- Aging (faixas de atraso)
- Status: `aberta`, `em_negociacao`, `acordo_firmado`, `paga`, `prescrita`, `judicial`
- Regras de prescrição automática

### M6 — Motor de Cobrança (Régua)
- Régua de cobrança configurável por tenant/carteira
- Etapas: SMS → WhatsApp → E-mail → Ligação → Carta → Jurídico
- Intervalo entre etapas (dias)
- Condições de avanço/parada
- Priorização por valor, aging, score

### M7 — Canal WhatsApp
- Integração via API oficial (Meta Business) ou Z-API
- Templates de mensagem aprovados
- Envio automático (IA) e manual (operador)
- Recebimento e parsing de respostas
- Detecção de intenção (IA): aceite, recusa, dúvida, agressividade
- Escalação automática para humano
- Fila de atendimento humano

### M8 — Canal E-mail
- Envio via Resend/SendGrid
- Templates HTML configuráveis
- Tracking de abertura e clique
- Respostas (inbox parsing — futuro)

### M9 — Canal Telefone (Ligação)
- Registro manual de ligações (operador)
- Campos: duração, resultado, resumo, próxima ação
- Gravação de chamadas (integração futura com PABX/VoIP)

### M10 — Negociação e Acordos
- Propostas de acordo (parcelas, desconto, data)
- Simulador de acordo (cálculo automático)
- Estados: `proposta_enviada`, `contraproposta`, `aceito`, `rejeitado`, `expirado`
- Aprovação de desconto acima de threshold (workflow)
- Geração de termo de acordo (PDF)
- Geração de confissão de dívida (PDF)
- Assinatura digital (integração futura)

### M11 — Boletos e Pagamentos
- Geração de boletos via gateway (Asaas, PagHiper, Banco Inter)
- Registro de pagamentos (webhook do gateway)
- Conciliação automática
- Baixa parcial e total
- Notificação de vencimento próximo
- Notificação de inadimplência do acordo

### M12 — Agente de IA
- Análise de mensagens recebidas (NLP)
- Geração de respostas empáticas e assertivas
- Classificação de intenção: `aceite`, `recusa`, `duvida`, `agressividade`, `silencio`
- Decisão automática: responder, escalar, aguardar
- Regras de escalação:
  - Devedor agressivo → escala imediato
  - Contraproposta fora da faixa → escala para supervisor
  - 3 mensagens sem avanço → escala para humano
  - Valor acima de threshold → sempre humano
- Contexto: histórico completo do devedor alimenta o prompt

### M13 — Trilha de Auditoria
- Registro automático de todas as ações (trigger de banco)
- Campos: `tenant_id`, `user_id`, `entity_type`, `entity_id`, `action`, `old_value`, `new_value`, `ip`, `timestamp`
- Imutável (sem UPDATE/DELETE na tabela de audit)
- Consulta e exportação por período

### M14 — Workflow de Aprovações
- Ações que exigem aprovação:
  - Desconto acima de X%
  - Acordo acima de Y parcelas
  - Baixa manual de dívida
  - Exclusão de devedor
  - Alteração de dados sensíveis
- Fila de aprovação para supervisores/gerentes
- Notificação em tempo real
- Registro na trilha de auditoria

### M15 — Dashboards
#### Dashboard Operacional
- Fila de atendimentos (WhatsApp, ligação)
- Acordos do dia / semana
- Promessas de pagamento pendentes
- Taxa de contato (contactabilidade)
- Tempo médio de resposta

#### Dashboard Gerencial
- Recuperação por carteira (R$ recuperado vs. R$ total)
- Taxa de acordo
- Aging da carteira
- Performance por operador
- Funil de cobrança (régua)
- Comparativo mensal

### M16 — Configurações
- Templates de mensagem (WhatsApp, e-mail, SMS)
- Templates de documentos (acordo, confissão)
- Régua de cobrança
- Faixas de desconto permitidas por perfil
- Horários de operação
- Blackout de cobrança (feriados, fins de semana)

---

## 4. ENTIDADES DO BANCO DE DADOS (Conceitual)

### Convenções
- Todas as tabelas possuem: `id (uuid PK)`, `tenant_id (uuid FK)`, `created_at`, `updated_at`, `deleted_at`
- Nomeação: snake_case, singular
- FK com `ON DELETE CASCADE` apenas para filhas diretas; demais `RESTRICT`

### Tabelas Principais

```
tenants
├── id, name, cnpj, email, phone, logo_url, settings (jsonb)
├── plan, status (active/suspended/cancelled)
└── created_at, updated_at

user_roles
├── id, user_id (FK auth.users), role (app_role enum)
└── tenant_id (FK tenants) — escopo do papel por tenant

profiles
├── id, user_id (FK auth.users), tenant_id (FK tenants)
├── full_name, avatar_url, phone
└── is_active, last_login_at

debtors (devedores)
├── id, tenant_id
├── name, document_type (cpf/cnpj), document_number
├── email, phone_primary, phone_secondary
├── address_street, address_city, address_state, address_zip
├── contact_score (0-100), contact_preference (whatsapp/email/phone)
├── lgpd_opt_out (boolean), opt_out_at
├── tags (text[])
└── notes

debts (dívidas)
├── id, tenant_id, debtor_id (FK debtors)
├── external_reference (referência do credor original)
├── creditor_name, creditor_document
├── original_amount, interest_amount, penalty_amount, total_amount
├── due_date, days_overdue (computed)
├── aging_bucket (enum: 0-30, 31-60, 61-90, 91-180, 181-360, 360+)
├── status (enum: aberta, em_negociacao, acordo_firmado, paga, prescrita, judicial, cancelada)
├── prescription_date
├── portfolio_id (FK portfolios)
└── metadata (jsonb)

portfolios (carteiras)
├── id, tenant_id
├── name, description
├── creditor_name, creditor_document
├── import_id (FK portfolio_imports)
├── total_debtors, total_amount
├── status (enum: ativa, pausada, encerrada)
└── assigned_team_id

portfolio_imports
├── id, tenant_id
├── file_name, file_url (storage)
├── column_mapping (jsonb)
├── total_rows, processed_rows, error_rows
├── status (enum: pending, processing, completed, failed)
├── error_log (jsonb)
└── imported_by (FK auth.users)

contacts (interações/contatos)
├── id, tenant_id, debtor_id (FK debtors), debt_id (FK debts)
├── channel (enum: whatsapp, email, phone, sms, letter)
├── direction (enum: inbound, outbound)
├── agent_type (enum: ai, human)
├── agent_user_id (FK auth.users, nullable — null se IA)
├── content (text), media_url
├── ai_intent_detected (enum: aceite, recusa, duvida, agressividade, silencio, null)
├── ai_confidence (float, 0-1)
├── escalated (boolean), escalated_reason
├── escalated_to (FK auth.users)
└── sent_at, delivered_at, read_at, responded_at

negotiations (negociações)
├── id, tenant_id, debtor_id, debt_id
├── status (enum: proposta_enviada, contraproposta, aceito, rejeitado, expirado, cancelado)
├── proposed_by (enum: system, operator, debtor)
├── original_total, discount_percent, discount_amount, final_amount
├── installments (int), first_due_date
├── installment_plan (jsonb: [{number, amount, due_date, status}])
├── requires_approval (boolean), approval_status (enum: pending, approved, rejected)
├── approved_by (FK auth.users), approved_at
├── expiration_date
├── notes
└── agreement_document_url, confession_document_url

payments
├── id, tenant_id, negotiation_id (FK negotiations), debt_id
├── installment_number
├── amount_expected, amount_paid
├── due_date, paid_at
├── payment_method (enum: boleto, pix, transferencia)
├── gateway_reference (id do boleto/pix no gateway)
├── status (enum: pending, paid, overdue, cancelled)
├── boleto_url, boleto_barcode
└── reconciled (boolean), reconciled_at

collection_rules (régua de cobrança)
├── id, tenant_id, portfolio_id (nullable — null = default do tenant)
├── name, is_active
├── steps (jsonb: [{order, channel, template_id, delay_days, conditions}])
└── priority_rules (jsonb)

collection_queue (fila de execução da régua)
├── id, tenant_id, debt_id, debtor_id
├── rule_id (FK collection_rules), current_step
├── status (enum: pending, in_progress, paused, completed, escalated)
├── next_action_at
├── assigned_to (FK auth.users, nullable)
└── ai_session_id

message_templates
├── id, tenant_id
├── channel (enum), name, category
├── subject (para email), body (com placeholders)
├── variables (text[])
├── is_approved (para WhatsApp Business API)
└── is_active

document_templates
├── id, tenant_id
├── type (enum: acordo, confissao_divida, notificacao_extrajudicial)
├── name, html_template (com placeholders)
└── is_active

approval_requests
├── id, tenant_id
├── entity_type, entity_id
├── action (enum: discount_above_threshold, manual_writeoff, debtor_deletion, data_change)
├── requested_by (FK auth.users)
├── details (jsonb)
├── status (enum: pending, approved, rejected)
├── decided_by (FK auth.users), decided_at
├── decision_notes
└── expires_at

audit_logs
├── id, tenant_id
├── user_id (FK auth.users), user_email
├── entity_type, entity_id
├── action (enum: create, update, delete, approve, reject, login, export, import)
├── old_value (jsonb), new_value (jsonb)
├── ip_address, user_agent
└── created_at
-- SEM updated_at, SEM deleted_at — imutável

notifications
├── id, tenant_id, user_id
├── type (enum: approval_required, payment_received, escalation, overdue_agreement, system)
├── title, message
├── entity_type, entity_id
├── is_read, read_at
└── created_at

teams
├── id, tenant_id
├── name, description
└── is_active

team_members
├── id, team_id (FK teams), user_id (FK auth.users)
└── role_in_team (enum: leader, operator)
```

### Enums

```sql
CREATE TYPE app_role AS ENUM ('super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly');
CREATE TYPE debt_status AS ENUM ('aberta', 'em_negociacao', 'acordo_firmado', 'paga', 'prescrita', 'judicial', 'cancelada');
CREATE TYPE channel_type AS ENUM ('whatsapp', 'email', 'phone', 'sms', 'letter');
CREATE TYPE contact_direction AS ENUM ('inbound', 'outbound');
CREATE TYPE agent_type AS ENUM ('ai', 'human');
CREATE TYPE ai_intent AS ENUM ('aceite', 'recusa', 'duvida', 'agressividade', 'silencio');
CREATE TYPE negotiation_status AS ENUM ('proposta_enviada', 'contraproposta', 'aceito', 'rejeitado', 'expirado', 'cancelado');
CREATE TYPE payment_status AS ENUM ('pending', 'paid', 'overdue', 'cancelled');
CREATE TYPE approval_status AS ENUM ('pending', 'approved', 'rejected');
CREATE TYPE import_status AS ENUM ('pending', 'processing', 'completed', 'failed');
CREATE TYPE aging_bucket AS ENUM ('0-30', '31-60', '61-90', '91-180', '181-360', '360+');
```

---

## 5. PERFIS DE USUÁRIOS E PERMISSÕES

| Papel | Descrição | Permissões |
|-------|-----------|------------|
| `super_admin` | Administrador da plataforma (SaaS) | Tudo. Gerencia tenants, planos, configurações globais |
| `tenant_admin` | Administrador do tenant | Gerencia usuários do tenant, configurações, templates, régua, dashboards |
| `supervisor` | Supervisor de equipe | Vê fila de todos os operadores, aprova ações sensíveis, reatribui filas, vê dashboards |
| `operator` | Operador de cobrança | Atende fila (WhatsApp, ligação), negocia, registra contatos, gera acordos dentro dos limites |
| `auditor` | Auditor | Somente leitura + trilha de auditoria + exportações |
| `readonly` | Visualizador | Somente leitura em dashboards e relatórios |

### Matriz de Permissões por Módulo

| Módulo | super_admin | tenant_admin | supervisor | operator | auditor | readonly |
|--------|:-----------:|:------------:|:----------:|:--------:|:-------:|:--------:|
| Tenants | CRUD | R (próprio) | — | — | R | — |
| Usuários | CRUD | CRUD (tenant) | R | — | R | — |
| Carteiras | CRUD | CRUD | R | R | R | R |
| Import | CRUD | CRUD | R | — | R | — |
| Devedores | CRUD | CRUD | RU | RU | R | R |
| Dívidas | CRUD | CRUD | RU | R | R | R |
| Contatos | CRUD | CRUD | CRUD | CRU | R | R |
| Negociações | CRUD | CRUD | CRUD + Aprovar | CRU (limite) | R | R |
| Pagamentos | CRUD | CRUD | RU | R | R | R |
| Documentos | CRUD | CRUD | CR | CR | R | R |
| Régua | CRUD | CRUD | R | — | R | — |
| Aprovações | CRUD | CRUD | Decidir | Solicitar | R | — |
| Auditoria | R | R | R | — | R | — |
| Dashboards | R | R | R | R (próprio) | R | R |
| Config | CRUD | CRUD | R | — | — | — |

---

## 6. FLUXOS CRÍTICOS

### F1 — Importação de Carteira
```
Upload .xlsx → Validação de formato → Wizard de mapeamento de colunas
→ Validação de dados (CPF, telefone, valores) → Preview com erros
→ Confirmação → Criação de portfolio + debtors + debts
→ Enfileiramento na régua de cobrança → Notificação ao supervisor
```
**Regras:**
- CPF/CNPJ duplicado no mesmo tenant → merge (atualiza dados, adiciona dívida)
- Telefone inválido → flag no devedor, score de contato reduzido
- Valor zerado ou negativo → rejeitado com log

### F2 — Régua de Cobrança (Execução Automática)
```
Cron (a cada hora) → Busca collection_queue onde next_action_at <= now()
→ Para cada item:
  1. Verifica blackout (horário, feriado, opt-out)
  2. Seleciona template do step atual
  3. Renderiza template com dados do devedor/dívida
  4. Envia via canal configurado (WhatsApp/Email/SMS)
  5. Cria registro em contacts
  6. Atualiza collection_queue (próximo step, next_action_at)
  7. Se último step → status = completed, notifica supervisor
```

### F3 — Atendimento WhatsApp (IA + Humano)
```
Mensagem recebida (webhook) → Cria contact (inbound)
→ IA analisa: intenção + sentimento + contexto histórico
→ DECISÃO:
  - aceite → Inicia negociação automática (M10)
  - dúvida → Responde com informações da dívida
  - recusa polida → Tenta contraproposta (se permitido)
  - agressividade → Escala imediato para humano
  - silêncio (3+ msgs sem resposta) → Escala para humano
  - valor > threshold → Escala para humano
  - contraproposta fora da faixa → Escala para supervisor

Escalação → Entra na fila de atendimento humano
→ Operador assume conversa → Registra contatos manualmente
→ Pode iniciar negociação, gerar acordo, agendar callback
```

### F4 — Negociação e Acordo
```
Operador/IA inicia proposta → Calcula desconto + parcelas
→ SE desconto > threshold do perfil:
    Cria approval_request → Notifica supervisor
    Supervisor aprova/rejeita → Prossegue ou cancela
→ Proposta enviada ao devedor (WhatsApp/email)
→ Devedor aceita → Status = aceito
→ Gera termo de acordo (PDF) → Envia ao devedor
→ Gera boletos para cada parcela → Envia primeiro boleto
→ Gera confissão de dívida (PDF, se aplicável)
→ Debt status = acordo_firmado
```

### F5 — Ciclo de Pagamento
```
Boleto gerado → Webhook do gateway: pago
→ Atualiza payment (paid, paid_at)
→ Verifica: todas parcelas pagas?
  - Sim → Debt status = paga → Notificação ao devedor + supervisor
  - Não → Aguarda próxima parcela
→ Se parcela vencida + 3 dias → Notificação de atraso ao devedor
→ Se parcela vencida + 15 dias → Acordo quebrado → Reabre dívida
→ Reinsere na régua de cobrança
```

### F6 — Workflow de Aprovação
```
Ação sensível detectada → Cria approval_request
→ Notificação realtime ao(s) aprovador(es)
→ Aprovador visualiza detalhes + contexto
→ Aprova → Executa ação → Registra audit_log
   OU Rejeita → Notifica solicitante → Registra audit_log
→ Se expirado (48h) → Auto-rejeita → Notifica
```

---

## 7. RISCOS E DEPENDÊNCIAS

### Dependências Externas
| Dependência | Propósito | Risco | Mitigação |
|-------------|-----------|-------|-----------|
| WhatsApp Business API (Meta) | Canal principal | Aprovação de templates, custos por mensagem, rate limits | Z-API como alternativa; fila de retry |
| Gateway de boletos (Asaas/PagHiper) | Geração e conciliação | Indisponibilidade, custos | Segundo gateway como fallback |
| OpenAI / LLM | Agente de IA | Latência, custos, alucinação | Prompts rigorosos, fallback para templates, limit de tokens |
| Provedor de e-mail (Resend) | Canal complementar | Deliverability | SPF/DKIM/DMARC configurados |

### Riscos de Negócio
| Risco | Impacto | Mitigação |
|-------|---------|-----------|
| LGPD — contato indevido | Multa + reputação | Opt-out obrigatório, blackout configurável, auditoria |
| CDC — cobrança abusiva | Processo + multa | Horários legais (8h-20h), linguagem aprovada, limites de contato/dia |
| Prescrição não detectada | Cobrança ilegal | Cálculo automático de prescrição, bloqueio de cobrança |
| Acordo sem governança | Prejuízo financeiro | Approval workflow obrigatório acima de thresholds |
| IA responde incorretamente | Acordo indevido, reclamação | Limites de autonomia, escalação agressiva, revisão humana |

### Decisões a Parametrizar (por tenant)
- [ ] Threshold de desconto para aprovação (ex: >30%)
- [ ] Máximo de parcelas permitido (ex: 12x)
- [ ] Horário de operação de cobrança
- [ ] Dias de blackout (feriados regionais)
- [ ] Máximo de contatos por dia por devedor
- [ ] Prazo de expiração de proposta (ex: 72h)
- [ ] Prazo de quebra de acordo por inadimplência (ex: 15 dias)
- [ ] Canais habilitados (whatsapp, email, phone, sms)
- [ ] Autonomia da IA (responder, negociar, apenas classificar)
- [ ] Templates de mensagem por etapa da régua
- [ ] Valor mínimo de dívida para cobrança ativa
- [ ] Regras de merge de devedores duplicados

---

## 8. ORDEM DE IMPLEMENTAÇÃO (FASES)

### Fase 1 — Fundação (Semanas 1-3)
- [x] Setup do projeto (React/Vite/Tailwind/Supabase)
- [ ] Design system (cores, tipografia, componentes base)
- [ ] Auth (login, registro, sessão)
- [ ] RBAC (user_roles, has_role, RLS)
- [ ] Modelo de dados core (tenants, profiles, debtors, debts, portfolios)
- [ ] CRUD de devedores
- [ ] CRUD de dívidas
- [ ] Trilha de auditoria (tabela + trigger)
- [ ] Layout base (sidebar, topbar, navegação)

### Fase 2 — Importação e Visualização (Semanas 4-5)
- [ ] Upload de planilha
- [ ] Wizard de mapeamento de colunas
- [ ] Validação e preview
- [ ] Processamento em background (Edge Function)
- [ ] Tela de carteiras (listagem, filtros, totais)
- [ ] Tela de devedores (busca, filtros, perfil individual)
- [ ] Dashboard operacional básico (contadores)

### Fase 3 — Régua de Cobrança e Templates (Semanas 6-7)
- [ ] CRUD de templates de mensagem
- [ ] Configuração da régua (steps, delays, canais)
- [ ] Motor de execução da régua (Edge Function + cron)
- [ ] Fila de cobrança (collection_queue)
- [ ] Log de execução

### Fase 4 — WhatsApp (Semanas 8-10)
- [ ] Integração com API de WhatsApp (envio)
- [ ] Webhook de recebimento
- [ ] Interface de chat (operador)
- [ ] Fila de atendimento
- [ ] Histórico de conversas por devedor

### Fase 5 — IA e Escalação (Semanas 11-13)
- [ ] Agente de IA (classificação de intenção)
- [ ] Respostas automáticas
- [ ] Regras de escalação
- [ ] Handoff IA → Humano
- [ ] Contexto do devedor no prompt

### Fase 6 — Negociação e Acordos (Semanas 14-16)
- [ ] Simulador de acordo
- [ ] Fluxo de proposta/contraproposta
- [ ] Workflow de aprovação
- [ ] Geração de termo de acordo (PDF)
- [ ] Geração de confissão de dívida (PDF)

### Fase 7 — Boletos e Pagamentos (Semanas 17-18)
- [ ] Integração com gateway de boletos
- [ ] Geração de boletos por parcela
- [ ] Webhook de pagamento
- [ ] Conciliação automática
- [ ] Quebra de acordo por inadimplência

### Fase 8 — Dashboards e Relatórios (Semanas 19-20)
- [ ] Dashboard gerencial (recuperação, aging, funil)
- [ ] Dashboard operacional (fila, performance)
- [ ] Exportação de relatórios (CSV/Excel)
- [ ] Filtros por período, carteira, operador

### Fase 9 — E-mail e Telefone (Semanas 21-22)
- [ ] Integração de e-mail (envio + tracking)
- [ ] Registro de ligações
- [ ] Agendamento de callback

### Fase 10 — Polimento e Compliance (Semanas 23-24)
- [ ] LGPD: opt-out, anonimização, exportação de dados
- [ ] Notificações realtime (Supabase Realtime)
- [ ] Configurações avançadas por tenant
- [ ] Testes E2E
- [ ] Documentação de API

---

## 9. REGRAS CRÍTICAS DE NEGÓCIO

### R1 — Horário Legal de Cobrança
- Contato permitido apenas entre 8h e 20h (horário local do devedor)
- Sábado: 8h-14h
- Domingo e feriados: proibido
- Configurável por tenant

### R2 — Limite de Contatos
- Máximo de 3 contatos por dia por devedor (configurável)
- Mínimo de 24h entre contatos do mesmo canal
- Exceção: resposta do devedor reseta o contador

### R3 — Prescrição
- Dívidas com prescrição atingida: bloqueio automático de cobrança
- Alerta 30 dias antes da prescrição
- Prescrição padrão: 5 anos (configurável por tipo de dívida)

### R4 — Desconto e Aprovação
- Operador: até 20% de desconto (configurável)
- Supervisor: até 40%
- Acima: requer aprovação de tenant_admin
- Todo desconto gera audit_log

### R5 — Quebra de Acordo
- Parcela vencida + 3 dias: notificação amigável
- Parcela vencida + 15 dias: acordo quebrado automaticamente
- Dívida reaberta com valor remanescente
- Reinserção na régua de cobrança

### R6 — IA — Limites de Autonomia
- IA pode: responder dúvidas, enviar proposta padrão, classificar intenção
- IA NÃO pode: conceder desconto acima de 10%, aceitar contraproposta, gerar documento
- Qualquer ação fora do escopo → escalação

### R7 — Auditoria
- Toda mutação de dados gera registro imutável
- Login/logout registrados
- Exportações registradas
- Aprovações/rejeições registradas com justificativa

### R8 — LGPD
- Opt-out de comunicação a qualquer momento
- Direito de acesso: exportação dos dados do devedor
- Direito de exclusão: anonimização (não delete físico)
- Consentimento rastreável

---

## 10. STACK TÉCNICA RECOMENDADA

| Camada | Tecnologia |
|--------|-----------|
| Frontend | React 18 + Vite + TypeScript + Tailwind CSS |
| UI Components | shadcn/ui customizado |
| State | TanStack Query + Zustand (local) |
| Backend | Lovable Cloud (Supabase) |
| Auth | Supabase Auth |
| Database | PostgreSQL (Supabase) |
| Realtime | Supabase Realtime |
| Edge Functions | Deno (Supabase Edge Functions) |
| Storage | Supabase Storage (documentos, planilhas) |
| WhatsApp | Meta Business API ou Z-API |
| E-mail | Resend |
| Boletos | Asaas ou PagHiper |
| IA/LLM | OpenAI GPT-4o via Edge Function |
| PDF | jsPDF ou Puppeteer (via Edge Function) |
| Charts | Recharts |

---

## 11. GLOSSÁRIO

| Termo | Definição |
|-------|-----------|
| Carteira (Portfolio) | Conjunto de dívidas de um mesmo credor, importadas juntas |
| Devedor (Debtor) | Pessoa física ou jurídica com dívida |
| Dívida (Debt) | Obrigação financeira pendente |
| Régua de cobrança | Sequência automatizada de ações de cobrança |
| Aging | Classificação da dívida por tempo de atraso |
| Acordo | Negociação aceita entre credor e devedor |
| Confissão de dívida | Documento legal onde o devedor reconhece a dívida |
| Handoff | Transferência de atendimento de IA para humano |
| Escalação | Encaminhamento para nível superior de autoridade |
| Blackout | Período em que cobrança é proibida |
| Score de contato | Probabilidade de alcançar o devedor |
| Tenant | Empresa/organização cliente da plataforma |

---

*Knowledge file gerado em 2026-03-26. Versão 1.0.*
*Próxima ação recomendada: iniciar Fase 1 — Fundação.*
