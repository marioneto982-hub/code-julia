# Checklist — Controle da IA (validação manual no Supabase Studio)

Tenant de teste + usuário com o **mesmo papel** do app. Anotar `tenant_id` e o período da aba (Hoje / Ontem / 7 dias).

---

## RLS por `tenant_id`

- [ ] Sem permissão ao tenant: não vazar linhas de outros tenants (ou falhar conforme política).
- [ ] Com usuário do tenant: só linhas com **`tenant_id`** esperado.
- [ ] `tenant_id` da sessão no app = usado nas queries da aba.

## Período / data

- [ ] Intervalo **semiaberto** `[dateFrom, dateTo)`: **`gte`** no início, **`lt`** no fim.
- [ ] **Ontem:** de meia-noite de ontem até **antes** de meia-noite de hoje (local).
- [ ] **Hoje / 7 dias:** teto = instante do carregamento — bordas limítrofes são normais.
- [ ] **Timezone:** filtros no app seguem **hora local**; no Studio os timestamps costumam estar em **UTC** — atenção na virada do dia.

## `communication_logs`

- [ ] `sent_at` não nulo, `tenant_id` certo, dentro do semiaberto.
- [ ] Contagem manual coerente com o card **Mensagens enviadas** (diferença mínima se “agora” mudou entre UI e Studio).
- [ ] MVP **não** filtra por status de entrega.

## `case_interactions`

- [ ] **`emitter_type` = human** onde aplicável.
- [ ] `occurred_at` no semiaberto.
- [ ] Contagem manual ≈ card **Respostas humanas**.

## `ai_sessions`

- [ ] `started_at` no semiaberto; `tenant_id` correto.
- [ ] Contagem manual ≈ card **Sessões de IA** (MVP = total no período, sem quebra por status na query).

## `conversation_errors`

- [ ] `created_at` com **`gte` + `lt`** como nas KPIs.
- [ ] Lista na UI (ordem, até ~100 linhas exibidas) faz sentido.

## Query manual × UI

- [ ] Mesmo tenant, mesmo recorte de datas: números da aba batem com filtro no Studio após **Atualizar**.
- [ ] Sem tenant na sessão: mensagem de **contexto indisponível**, não “período zerado”.

## Limitações conhecidas

- [ ] **Taxa de resposta:** indicador operacional (duas contagens), não causal.
- [ ] **Saúde da Julia** e **conversas ativas:** lógica própria / tempo real — **não** seguem o seletor de período.
- [ ] Taxa pode passar de 100% no cálculo bruto; a UI limita a exibição.
