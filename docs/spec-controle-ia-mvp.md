# Especificação Técnica MVP — Aba "Controle da IA"

**Data:** 2026-04-02
**Projeto:** RecuperaCRM — Dashboard Operacional
**Escopo:** MVP sem tabelas novas, sem refatoração, reutilizando componentes existentes
**Base:** Análise dos arquivos reais do projeto em 2026-04-02

---

## Contexto da Análise

Arquivos lidos para fundamentar esta especificação:

| Arquivo | O que foi extraído |
|--------|-------------------|
| `src/pages/OperationalDashboardPage.tsx` | Estrutura exata do Tabs, padrão de layout, componentes locais |
| `src/components/dashboard/ActiveAIConversations.tsx` | Queries em `ai_sessions`, estrutura de dados, realtime |
| `src/components/dashboard/JuliaHealthCard.tsx` | Uso de `useErrorStats`, thresholds de saúde |
| `src/components/dashboard/DashboardKpiCards.tsx` | Padrão de card com `<Progress>` |
| `src/hooks/useConversationErrors.ts` | Exports, interfaces, filtros disponíveis, `getErrorLabel` |
| `src/hooks/useAIAgent.ts` | `useAISessions` e estrutura de `ai_sessions` |
| `src/hooks/useDashboardMetrics.ts` | Padrão de hooks com `useQuery`, interfaces tipadas |
| `supabase/migrations/` | DDL das tabelas: colunas reais, tipos, índices, RLS |
| `src/integrations/supabase/types.ts` | Tipos TypeScript gerados das tabelas |

**Tabela `daily_ai_reports`:** não existe no schema atual — não é referenciada nesta spec.

---

## 1. Estrutura da Aba

### Ponto de entrada

**`src/pages/OperationalDashboardPage.tsx`** — adicionar terceiro `TabsTrigger value="ai-control"` na `TabsList` existente (linha 341). O `grid-cols-2` do `TabsList` passa para `grid-cols-3`. A condição de render na linha 352 ganha um terceiro bloco.

### Layout visual

```
┌──────────────────────────────────────────────────────────────────┐
│  [ Hoje ]  [ Ontem ]  [ 7 dias ]             ← filtro de período │
├─────────────┬─────────────┬─────────────┬───────────────────────┤
│  Mensagens  │  Mensagens  │  Taxa de    │  Sessões IA           │
│  Enviadas   │ Respondidas │  Resposta   │  no período           │
│   (count)   │   (count)   │   (%)       │  X total · Y ativas   │
├─────────────┴─────────────┴─────────────┼───────────────────────┤
│  JuliaHealthCard (reaproveitado)         │ ActiveAIConversations │
│  Erros hoje · Autocorreção              │ (reaproveitado)       │
│  Pendentes · Erro frequente             │ Tempo real            │
├──────────────────────────────────────────┴───────────────────────┤
│  Lista de Erros do Período                                       │
│  Horário │ Devedor │ Tipo de Erro │ Fase │ Autocorrigido │ Humano│
└──────────────────────────────────────────────────────────────────┘
```

### Detalhamento de cada bloco

#### Filtro de período
- `useState<'today' | 'yesterday' | '7d'>('today')`
- Três `<Button>` inline com `variant="outline"` / `variant="default"` para indicar seleção
- Sem dropdown, sem DatePicker — é MVP
- O valor controla **todas** as queries da aba via prop drilling simples

#### 4 KPI cards (`grid-cols-2 lg:grid-cols-4 gap-3`)

| Card | Valor exibido | Subtexto |
|------|--------------|----------|
| Mensagens Enviadas | COUNT de `communication_logs` | "no período" |
| Msgs Respondidas | COUNT de `case_interactions` onde `emitter_type = 'human'` | "devedores" |
| Taxa de Resposta | percentual calculado | barra `<Progress>` shadcn; exibir "—" se enviadas = 0 |
| Sessões IA | total iniciadas no período | "X ativas · Y handoffs · Z concluídas" |

#### Bloco duplo (`grid lg:grid-cols-2 gap-4`)
Mesmo padrão usado na linha 145 de `OperationalDashboardPage.tsx`:
- **Esquerda:** `<JuliaHealthCard />` — sem alteração alguma; usa `useErrorStats` internamente que já filtra por hoje
- **Direita:** `<ActiveAIConversations />` — sem alteração alguma; tem realtime + refresh a cada 30s

#### Lista de Erros do Período
- Tabela com 6 colunas: `Horário | Devedor | Tipo de Erro | Fase | Autocorrigido | Requer Humano`
- Alimentada por `useConversationErrors({ dateFrom: start, dateTo: end })` — hook já existe com esses parâmetros
- `getErrorLabel(tipo_erro)` para traduzir os códigos (ex: `ERRO_DUPLA_PERGUNTA` → "Duas perguntas")
- Máximo 100 linhas (já é o limite padrão do hook)
- `<Skeleton>` enquanto carrega; `EmptyState` inline se vazio

---

## 2. Mapeamento de Dados

### Tabela por métrica

| Métrica | Tabela | Coluna de data | Filtros adicionais |
|---------|--------|----------------|--------------------|
| Mensagens Enviadas | `communication_logs` | `sent_at` | `tenant_id` |
| Mensagens Respondidas | `case_interactions` | `occurred_at` | `emitter_type = 'human'` |
| Taxa de Resposta | calculado | — | — |
| Sessões IA total/breakdown | `ai_sessions` | `started_at` | `tenant_id`, GROUP BY `status` |
| Sessões ativas agora | `ai_sessions` | — | `status = 'active'` (tempo real via `ActiveAIConversations`) |
| Lista de erros | `conversation_errors` | `created_at` | `tenant_id` |
| Card saúde da Julia | `conversation_errors` | `created_at` | encapsulado em `useErrorStats` — sempre "hoje" |

### Schema das tabelas relevantes (colunas usadas)

#### `communication_logs`
```
id          UUID
tenant_id   UUID  ← filtro RLS
sent_at     TIMESTAMPTZ  ← filtro de período
channel     TEXT  (whatsapp, email, sms…)
status      TEXT  (sent, delivered, failed, pending…)
case_id     UUID
debtor_id   UUID
message     TEXT
```

#### `case_interactions`
```
id                        UUID
tenant_id                 UUID  ← filtro RLS
occurred_at               TIMESTAMPTZ  ← filtro de período
emitter_type              ENUM (human, ai, system)  ← filtro 'human'
channel                   ENUM (whatsapp, email, call…)
interaction_classification ENUM
delivery_status           ENUM
case_id                   UUID
```

#### `ai_sessions`
```
id                UUID
tenant_id         UUID  ← filtro RLS
started_at        TIMESTAMPTZ  ← filtro de período
status            ENUM (active, completed, handed_off, failed)  ← GROUP BY
ended_at          TIMESTAMPTZ
total_turns       INTEGER
negotiation_phase INTEGER
case_id           UUID
```

#### `conversation_errors`
```
id              UUID
tenant_id       UUID  ← filtro RLS
created_at      TIMESTAMPTZ  ← filtro de período
tipo_erro       TEXT  (ERRO_DUPLA_PERGUNTA, ERRO_PALAVRA_PROIBIDA…)
devedor_nome    TEXT
fase_atual      INTEGER
autocorrigido   BOOLEAN
requer_humano   BOOLEAN
visualizado     BOOLEAN
caso_id         UUID
session_id      UUID
```

### Por que `emitter_type = 'human'` para "respondidas"
É o único critério confiável disponível sem tabela nova. Qualquer mensagem recebida de um devedor (`emitter_type = 'human'`) representa uma resposta real no período — independente do canal.

### Por que não filtrar `communication_logs` por `status`
Sem auditoria dos valores reais de `status` em produção, filtrar por `'sent'` ou `'delivered'` pode excluir registros válidos. No MVP, contar tudo do período é conservador e seguro.

---

## 3. Regras de Cálculo

### Limites de período

```typescript
export type AIPeriod = 'today' | 'yesterday' | '7d';

export function getPeriodRange(period: AIPeriod): { start: string; end?: string } {
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);

  if (period === 'today') {
    return { start: startOfToday.toISOString() };
    // sem end = aberto até agora
  }

  if (period === 'yesterday') {
    const startOfYesterday = new Date(startOfToday);
    startOfYesterday.setDate(startOfYesterday.getDate() - 1);
    return {
      start: startOfYesterday.toISOString(),
      end: startOfToday.toISOString(),   // exclusivo: < 00:00 de hoje
    };
  }

  // '7d' — inclui hoje, últimos 7 dias completos
  const start7d = new Date(startOfToday);
  start7d.setDate(start7d.getDate() - 6);
  return { start: start7d.toISOString() };
}
```

### Mensagens Enviadas

```sql
SELECT COUNT(*)
FROM communication_logs
WHERE tenant_id = :tenantId
  AND sent_at >= :start
  [AND sent_at < :end]   -- apenas para period = 'yesterday'
```

Supabase client:
```typescript
let q = supabase
  .from('communication_logs')
  .select('*', { count: 'exact', head: true })
  .eq('tenant_id', tenantId)
  .gte('sent_at', start);
if (end) q = q.lt('sent_at', end);
const { count } = await q;
```

### Mensagens Respondidas

```sql
SELECT COUNT(*)
FROM case_interactions
WHERE tenant_id = :tenantId
  AND emitter_type = 'human'
  AND occurred_at >= :start
  [AND occurred_at < :end]
```

Supabase client:
```typescript
let q = supabase
  .from('case_interactions')
  .select('*', { count: 'exact', head: true })
  .eq('tenant_id', tenantId)
  .eq('emitter_type', 'human')
  .gte('occurred_at', start);
if (end) q = q.lt('occurred_at', end);
const { count } = await q;
```

### Taxa de Resposta

```typescript
const taxa: number | null =
  enviadas > 0
    ? Math.round((respondidas / enviadas) * 100)
    : null;
// Exibir "—" quando null (evita mostrar "0%" quando não há dados)
// Clampar em 100% caso respondidas > enviadas (dados desincronizados)
const taxaDisplay = taxa !== null ? Math.min(taxa, 100) : null;
```

### Sessões IA no período

```sql
SELECT status, COUNT(*) AS count
FROM ai_sessions
WHERE tenant_id = :tenantId
  AND started_at >= :start
  [AND started_at < :end]
GROUP BY status
```

Supabase client + redução no cliente:
```typescript
let q = supabase
  .from('ai_sessions')
  .select('status')
  .eq('tenant_id', tenantId)
  .gte('started_at', start);
if (end) q = q.lt('started_at', end);
const { data } = await q;

const rows = data || [];
const count = (s: string) => rows.filter(r => r.status === s).length;
return {
  total:     rows.length,
  ativas:    count('active'),
  concluidas: count('completed'),
  handoffs:  count('handed_off'),
  falhas:    count('failed'),
};
```

> **Nota:** GROUP BY via RPC seria mais eficiente para volumes grandes, mas `SELECT status` com redução no cliente é suficiente para MVP e evita criar uma nova função no banco.

---

## 4. Implementação Mínima

### Arquivos a criar — 2 arquivos

---

#### `src/hooks/useAIControlMetrics.ts`

**Exports públicos:**

```typescript
export type AIPeriod = 'today' | 'yesterday' | '7d';

export function getPeriodRange(period: AIPeriod): { start: string; end?: string }

export function useAIControlMetrics(period: AIPeriod): {
  enviadas: number;
  respondidas: number;
  taxa: number | null;
  sessoes: {
    total: number;
    ativas: number;
    concluidas: number;
    handoffs: number;
    falhas: number;
  };
  isLoading: boolean;
  error: Error | null;
}
```

**Internamente:** 3 `useQuery` independentes — o React Query paraleliza automaticamente quando chamados no mesmo render:

1. `queryKey: ['ai-control-sent', tenantId, period]`
   → `communication_logs` com `.select('*', { count: 'exact', head: true })`

2. `queryKey: ['ai-control-responses', tenantId, period]`
   → `case_interactions` com `.select('*', { count: 'exact', head: true })` + `emitter_type = 'human'`

3. `queryKey: ['ai-control-sessions', tenantId, period]`
   → `ai_sessions` com `.select('status')` + redução no cliente

Cada query chama `getPeriodRange(period)` e aplica `.gte` + `.lt` conforme o retorno.

`isLoading` agregado: `isLoading1 || isLoading2 || isLoading3`
`error` agregado: `error1 ?? error2 ?? error3`

---

#### `src/components/dashboard/AIControlTab.tsx`

**Imports necessários:**
```typescript
import { useState } from "react";
import { useAIControlMetrics, getPeriodRange, type AIPeriod } from "@/hooks/useAIControlMetrics";
import { useConversationErrors, getErrorLabel } from "@/hooks/useConversationErrors";
import { ActiveAIConversations } from "./ActiveAIConversations";
import { JuliaHealthCard } from "./JuliaHealthCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckCircle, AlertTriangle } from "lucide-react";
```

**Estrutura interna:**
```typescript
export function AIControlTab() {
  const [period, setPeriod] = useState<AIPeriod>('today');

  const { enviadas, respondidas, taxa, sessoes, isLoading } =
    useAIControlMetrics(period);

  const { start, end } = getPeriodRange(period);
  const { data: errors, isLoading: loadingErrors } = useConversationErrors({
    dateFrom: start,
    dateTo: end,
  });

  // render: filtro → 4 cards → bloco duplo → tabela erros
}
```

Componentes locais mínimos (inline, não extrair):
- `EmptyState` — `<div className="flex flex-col items-center py-8 text-muted-foreground">` com `<CheckCircle>`
- `ErrorState` — `<div className="flex flex-col items-center py-6 text-destructive">` com `<AlertTriangle>`

Ambos já existem como funções locais em `OperationalDashboardPage.tsx` (linhas 23-39) — copiar inline; não vale extração para componente compartilhado no MVP.

---

### Arquivos a alterar — 1 arquivo, 3 pontos cirúrgicos

**`src/pages/OperationalDashboardPage.tsx`**

**Ponto 1 — Import** (após a linha 9, junto aos outros imports de components):
```typescript
import { AIControlTab } from "@/components/dashboard/AIControlTab";
```

**Ponto 2 — `TabsList`** (linha 341): `grid-cols-2` → `grid-cols-3`, novo trigger no final:
```tsx
<TabsList className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex h-auto sm:h-10">
  <TabsTrigger value="overview">Visão geral</TabsTrigger>
  <TabsTrigger value="charges">Gestão de Cobranças</TabsTrigger>
  <TabsTrigger value="ai-control">Controle da IA</TabsTrigger>
</TabsList>
```

**Ponto 3 — Render condicional** (linha 352): substituir a ternária por condicionais separados:
```tsx
{tab === "overview" && <OperationalOverviewTab />}
{tab === "charges" && <ChargeManagementSection />}
{tab === "ai-control" && <AIControlTab />}
```

---

### Componentes reaproveitados sem modificação

| Componente / Export | Arquivo | Uso na aba |
|--------------------|---------|-----------|
| `<JuliaHealthCard />` | `src/components/dashboard/JuliaHealthCard.tsx` | Bloco esquerdo — render direto |
| `<ActiveAIConversations />` | `src/components/dashboard/ActiveAIConversations.tsx` | Bloco direito — render direto |
| `useConversationErrors(filters)` | `src/hooks/useConversationErrors.ts` | Lista de erros — já aceita `dateFrom`/`dateTo` |
| `useErrorStats()` | `src/hooks/useConversationErrors.ts` | Já consumido internamente por `JuliaHealthCard` |
| `getErrorLabel(tipo)` | `src/hooks/useConversationErrors.ts` | Traduz `tipo_erro` na tabela |
| `formatCurrency` | `src/hooks/useDashboardMetrics.ts` | Não necessário no MVP desta aba |

---

## 5. Ordem de Execução

### Passo 1 — Validar queries no Supabase Studio (sem código)
Antes de escrever o hook, rodar manualmente:

```sql
-- Mensagens enviadas (ajustar data)
SELECT COUNT(*) FROM communication_logs
WHERE tenant_id = '<seu-tenant-id>'
  AND sent_at >= '2026-04-02T00:00:00Z';

-- Mensagens respondidas
SELECT COUNT(*) FROM case_interactions
WHERE tenant_id = '<seu-tenant-id>'
  AND emitter_type = 'human'
  AND occurred_at >= '2026-04-02T00:00:00Z';

-- Sessões por status
SELECT status, COUNT(*) FROM ai_sessions
WHERE tenant_id = '<seu-tenant-id>'
  AND started_at >= '2026-04-02T00:00:00Z'
GROUP BY status;
```

**Critério de done:** todas retornam dados sem erro de permissão (RLS bloqueando).

---

### Passo 2 — Criar `src/hooks/useAIControlMetrics.ts`
- Implementar `getPeriodRange()`
- Implementar as 3 queries com `useQuery`
- Retornar objeto unificado com `isLoading` e `error` agregados

**Critério de done:** hook retorna sem erro no console, valores coerentes com o Studio.

---

### Passo 3 — Criar `src/components/dashboard/AIControlTab.tsx` (estrutura)
- Filtro de período (3 botões, estado local)
- 4 KPI cards com `<Skeleton>` no lugar dos valores
- Grid duplo com `<JuliaHealthCard />` + `<ActiveAIConversations />`
- Tabela de erros com `<Skeleton>`

**Critério de done:** aba renderiza visualmente sem erros de runtime, componentes existentes carregam.

---

### Passo 4 — Conectar hook aos 4 KPI cards
- Substituir `<Skeleton>` pelos dados reais de `useAIControlMetrics(period)`
- Testar troca de período e confirmar que valores mudam

**Critério de done:** ao clicar Hoje/Ontem/7 dias, os 4 cards atualizam.

---

### Passo 5 — Conectar `useConversationErrors` à tabela de erros
- Passar `{ dateFrom: start, dateTo: end }` derivados de `getPeriodRange(period)`
- Renderizar linhas com `getErrorLabel(tipo_erro)`
- Tratar lista vazia com `EmptyState` inline

**Critério de done:** erros aparecem; ao trocar período, a lista muda.

---

### Passo 6 — Modificar `OperationalDashboardPage.tsx`
- Adicionar import `AIControlTab`
- Ajustar `grid-cols-2` → `grid-cols-3` no `TabsList`
- Adicionar `TabsTrigger value="ai-control"`
- Adicionar bloco de render condicional

**Critério de done:** aba aparece no dashboard; tabs "Visão geral" e "Gestão de Cobranças" continuam intactas.

---

### Passo 7 — Validação final
- Cada período (Hoje / Ontem / 7 dias) produz valores diferentes nos 4 cards
- `JuliaHealthCard` e `ActiveAIConversations` carregam sem erro
- Trocar de aba e voltar não quebra estado nem dispara queries duplicadas
- Nenhum `console.error` de RLS, tipo inválido ou query malformada
- Em mobile (`grid-cols-2`): cards empilham corretamente, tabela tem scroll horizontal

---

## Garantias do MVP

| Regra | Status |
|-------|--------|
| Sem tabela nova | Usa apenas `communication_logs`, `case_interactions`, `ai_sessions`, `conversation_errors` |
| Sem `daily_ai_reports` | Tabela não existe no schema — não referenciada |
| Sem refatoração | 2 arquivos novos, 3 pontos de alteração em 1 arquivo existente |
| Componentes reaproveitados | `JuliaHealthCard`, `ActiveAIConversations`, `useConversationErrors`, `getErrorLabel` — zero modificação |
| Nomes reais | Todos os arquivos, colunas, enums e hooks verificados no código atual em 2026-04-02 |
| Lazy render | `<AIControlTab />` só monta quando a aba é selecionada — não impacta performance das outras abas |
