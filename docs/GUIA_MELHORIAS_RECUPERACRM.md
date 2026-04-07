# RecuperaCRM — Guia Completo de Melhorias

> Documento gerado em 29/03/2026
> Autor: Engenheiro Autônomo TI
> Projeto: RecuperaCRM (Supabase + React + Vite)

---

## Índice

1. [Configurar Secrets Faltantes](#1-configurar-secrets-faltantes)
2. [Monitoramento de Erros (Sentry)](#2-monitoramento-de-erros-sentry)
3. [CI/CD com GitHub Actions](#3-cicd-com-github-actions)
4. [Remover Mock Data de Produção](#4-remover-mock-data-de-produção)
5. [Expandir Testes Automatizados](#5-expandir-testes-automatizados)
6. [Observabilidade e Métricas](#6-observabilidade-e-métricas)
7. [PWA (Progressive Web App)](#7-pwa-progressive-web-app)
8. [Documentação Técnica](#8-documentação-técnica)
9. [Backup e Disaster Recovery](#9-backup-e-disaster-recovery)
10. [Rate Limiting no Frontend](#10-rate-limiting-no-frontend)
11. [Internacionalização (i18n)](#11-internacionalização-i18n)
12. [Containerização com Docker](#12-containerização-com-docker)
13. [Otimização de Bundle](#13-otimização-de-bundle)
14. [Feature Flags](#14-feature-flags)
15. [Notificações Push](#15-notificações-push)

---

## 1. Configurar Secrets Faltantes

**Prioridade:** CRÍTICA
**Impacto:** Asaas, ZapSign, e criptografia inteiros estão bloqueados
**Onde fazer:** Supabase Dashboard → Project Settings → Edge Functions → Secrets

### Passo 1 — Gerar ENCRYPTION_KEY

No terminal local:
```bash
openssl rand -base64 32
# Exemplo de saída: x7K9mP2vQ8rT5wY1zB4nG6jH3cF0dA8e
```

### Passo 2 — Adicionar no Supabase Dashboard

1. Abra: https://supabase.com/dashboard/project/fpbpsemgbynkwzbcpixa/settings/functions
2. Clique em "Add new secret"
3. Nome: `ENCRYPTION_KEY`
4. Valor: cole a string gerada no passo 1
5. Salve

### Passo 3 — Configurar no PostgreSQL

Vá em SQL Editor (https://supabase.com/dashboard/project/fpbpsemgbynkwzbcpixa/sql) e execute:

```sql
-- Habilitar extensão de criptografia
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Configurar a chave no banco
ALTER DATABASE postgres SET app.encryption_key TO 'COLE_A_MESMA_KEY_AQUI';

-- Testar
SELECT pgp_sym_decrypt(
  pgp_sym_encrypt('ok', current_setting('app.encryption_key')),
  current_setting('app.encryption_key')
);
-- Deve retornar: 'ok'
```

### Passo 4 — Gerar ZAPSIGN_WEBHOOK_TOKEN

```bash
openssl rand -hex 32
```

Adicione como secret no mesmo painel:
- Nome: `ZAPSIGN_WEBHOOK_TOKEN`
- Valor: o hash gerado

### Passo 5 — Verificar leitura nas Edge Functions

Confirme que as funções leem corretamente:
```typescript
// Em qualquer Edge Function que use:
const key = Deno.env.get('ENCRYPTION_KEY');
const zapToken = Deno.env.get('ZAPSIGN_WEBHOOK_TOKEN');
```

### Verificação final

Teste a função `generate-payment` via curl:
```bash
curl -X POST \
  https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/generate-payment \
  -H "Authorization: Bearer SEU_SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -d '{"case_id": "UM_CASE_ID_REAL"}'
```

Se retornar 200 (ou erro de negócio, não erro de ENCRYPTION_KEY), está funcionando.

---

## 2. Monitoramento de Erros (Sentry)

**Prioridade:** CRÍTICA
**Impacto:** Sem isso, erros em produção são invisíveis
**Onde fazer:** Frontend (src/) + Edge Functions (supabase/functions/)

### Passo 1 — Criar conta no Sentry

1. Acesse https://sentry.io/signup/
2. Crie um projeto "React" (para o frontend)
3. Crie um segundo projeto "Node" (para as Edge Functions Deno)
4. Anote os DSN de cada projeto

### Passo 2 — Instalar no Frontend

```bash
cd /caminho/do/projeto
npm install @sentry/react
```

### Passo 3 — Configurar no main.tsx

Edite `src/main.tsx`:
```typescript
import * as Sentry from "@sentry/react";

Sentry.init({
  dsn: "https://SEU_DSN_AQUI@sentry.io/PROJETO_ID",
  environment: import.meta.env.MODE, // "development" ou "production"
  tracesSampleRate: 0.2, // 20% das transações para performance
  replaysSessionSampleRate: 0.1,
  integrations: [
    Sentry.browserTracingIntegration(),
    Sentry.replayIntegration(),
  ],
});
```

### Passo 4 — Adicionar Error Boundary global

Edite `src/App.tsx`, envolva o conteúdo com:
```tsx
import * as Sentry from "@sentry/react";

// Substitua o return principal por:
return (
  <Sentry.ErrorBoundary fallback={<p>Algo deu errado. Tente recarregar.</p>}>
    <QueryClientProvider client={queryClient}>
      {/* ... todo o conteúdo existente ... */}
    </QueryClientProvider>
  </Sentry.ErrorBoundary>
);
```

### Passo 5 — Configurar nas Edge Functions

Adicione o secret `SENTRY_DSN` no Supabase Dashboard.

Crie o arquivo `supabase/functions/_shared/sentry.ts`:
```typescript
export function captureException(error: Error, context?: Record<string, unknown>) {
  const dsn = Deno.env.get("SENTRY_DSN");
  if (!dsn) return;

  // Enviar para Sentry via HTTP (Deno não tem SDK nativo)
  fetch("https://sentry.io/api/PROJETO_ID/store/", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=SUA_KEY`,
    },
    body: JSON.stringify({
      exception: { values: [{ type: error.name, value: error.message }] },
      extra: context,
      timestamp: Date.now() / 1000,
    }),
  }).catch(() => {}); // Fire and forget
}
```

Use em qualquer Edge Function:
```typescript
import { captureException } from "../_shared/sentry.ts";

try {
  // lógica
} catch (err) {
  captureException(err, { functionName: "generate-payment", caseId });
  // continuar tratamento normal
}
```

### Alternativa mais simples: LogFlare

Se preferir não criar conta no Sentry, o Supabase tem integração nativa com LogFlare:

1. Supabase Dashboard → Settings → Log Drain
2. Conectar LogFlare
3. Todos os `console.log/error` das Edge Functions aparecem automaticamente
4. Configure alertas no LogFlare para erros

---

## 3. CI/CD com GitHub Actions

**Prioridade:** CRÍTICA
**Impacto:** Toda mudança vai para produção sem testes
**Onde fazer:** `.github/workflows/` na raiz do repositório

### Passo 1 — Criar o diretório

```bash
mkdir -p .github/workflows
```

### Passo 2 — Criar workflow de testes

Crie `.github/workflows/ci.yml`:
```yaml
name: CI — Testes e Build

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  test-and-build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node 20
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'

      - name: Instalar dependências
        run: npm ci

      - name: Lint
        run: npm run lint

      - name: Testes unitários
        run: npm run test

      - name: Build de produção
        run: npm run build
        env:
          VITE_SUPABASE_URL: ${{ secrets.VITE_SUPABASE_URL }}
          VITE_SUPABASE_PUBLISHABLE_KEY: ${{ secrets.VITE_SUPABASE_PUBLISHABLE_KEY }}

      - name: Upload artefato de build
        uses: actions/upload-artifact@v4
        with:
          name: dist
          path: dist/
```

### Passo 3 — Configurar secrets no GitHub

1. Vá em GitHub → Settings do repo → Secrets and variables → Actions
2. Adicione:
   - `VITE_SUPABASE_URL` = `https://fpbpsemgbynkwzbcpixa.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = sua anon key

### Passo 4 — (Opcional) Adicionar testes E2E

Crie `.github/workflows/e2e.yml`:
```yaml
name: E2E — Playwright

on:
  push:
    branches: [main]

jobs:
  e2e:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'
      - run: npm ci
      - run: npx playwright install --with-deps
      - run: npm run build
      - run: npx playwright test
        env:
          VITE_SUPABASE_URL: ${{ secrets.VITE_SUPABASE_URL }}
          VITE_SUPABASE_PUBLISHABLE_KEY: ${{ secrets.VITE_SUPABASE_PUBLISHABLE_KEY }}
```

---

## 4. Remover Mock Data de Produção

**Prioridade:** CRÍTICA
**Impacto:** Usuários veem dados falsos em 2 páginas
**Onde fazer:** `src/pages/DebtsPage.tsx` e `src/pages/CaseAssignmentPage.tsx`

### Arquivo 1 — DebtsPage.tsx

**Problema:** Linha 7 importa `mockDebts` e renderiza direto.

**Correção completa:**

```tsx
// src/pages/DebtsPage.tsx
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Search, Filter, ArrowUpDown } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";

function formatCurrency(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const statusBadge: Record<string, { label: string; cls: string }> = {
  aberta: { label: 'Aberta', cls: 'status-info' },
  em_negociacao: { label: 'Em Negociação', cls: 'status-pending' },
  acordo_firmado: { label: 'Acordo Firmado', cls: 'status-success' },
  paga: { label: 'Paga', cls: 'status-success' },
  prescrita: { label: 'Prescrita', cls: 'status-neutral' },
  judicial: { label: 'Judicial', cls: 'status-danger' },
  cancelada: { label: 'Cancelada', cls: 'status-neutral' },
};

export default function DebtsPage() {
  const { data: debts, isLoading, error } = useQuery({
    queryKey: ['debts'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('debts')
        .select(`
          id,
          external_reference,
          original_amount,
          total_amount,
          days_overdue,
          aging_bucket,
          status,
          debtor:debtors(full_name),
          creditor_name,
          portfolio_name
        `)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });

  if (isLoading) return <AppLayout><LoadingState /></AppLayout>;
  if (error) return <AppLayout><ErrorState message="Erro ao carregar dívidas" /></AppLayout>;
  if (!debts?.length) return <AppLayout><EmptyState title="Nenhuma dívida encontrada" /></AppLayout>;

  return (
    <AppLayout>
      {/* ... mesmo JSX, trocando mockDebts por debts ... */}
      {/* E ajustando os campos para match com o schema real */}
    </AppLayout>
  );
}
```

### Arquivo 2 — CaseAssignmentPage.tsx

**Problema:** Linha 9 importa `mockCases`.

**Correção:** Mesmo padrão — substituir por query real:
```tsx
const { data: cases, isLoading, error } = useQuery({
  queryKey: ['cases-for-assignment'],
  queryFn: async () => {
    const { data, error } = await supabase
      .from('collection_cases')
      .select(`
        id, case_number, stage, priority, assigned_to,
        debtor:debtors(full_name, document_number)
      `)
      .in('stage', ['novo', 'contato_inicial'])
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  },
});
```

### Passo final — Remover mock-data.ts (se não usado em mais nenhum lugar)

Verificar se algum outro arquivo importa de `mock-data.ts`:
```bash
grep -r "mock-data" src/ --include="*.tsx" --include="*.ts"
```

Se só esses dois usavam, pode deletar `src/lib/mock-data.ts`.

---

## 5. Expandir Testes Automatizados

**Prioridade:** CRÍTICA
**Impacto:** 749 linhas de teste para um CRM enterprise é insuficiente
**Onde fazer:** `src/test/` (unitários) + `tests/` ou `e2e/` (E2E)

### Passo 1 — Testes de Hooks (React Query)

Crie `src/test/hooks/useCaseData.test.ts`:
```typescript
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useCaseData } from '@/hooks/useCaseData';

// Mock do Supabase
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          data: [{ id: '1', case_number: 'CASE-001' }],
          error: null,
        }),
      }),
    }),
  },
}));

describe('useCaseData', () => {
  const wrapper = ({ children }) => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  };

  it('deve carregar dados do caso', async () => {
    const { result } = renderHook(() => useCaseData('case-id'), { wrapper });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data).toBeDefined();
  });
});
```

### Passo 2 — Testes de Componente

Crie `src/test/components/AppHeader.test.tsx`:
```typescript
import { render, screen } from '@testing-library/react';
import { AppHeader } from '@/components/layout/AppHeader';

// Mocks necessários
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'test@test.com' }, profile: { full_name: 'Test' } }),
}));

describe('AppHeader', () => {
  it('deve renderizar barra de busca', () => {
    render(<AppHeader />);
    expect(screen.getByPlaceholderText(/buscar/i)).toBeInTheDocument();
  });
});
```

### Passo 3 — Testes E2E com Playwright

Crie `tests/e2e/login.spec.ts`:
```typescript
import { test, expect } from '@playwright/test';

test('fluxo de login', async ({ page }) => {
  await page.goto('/login');
  await page.fill('[name="email"]', 'admin@teste.com');
  await page.fill('[name="password"]', 'senha123');
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL('/dashboard');
});

test('página de dívidas carrega dados reais', async ({ page }) => {
  // Após login...
  await page.goto('/debts');
  await expect(page.locator('table')).toBeVisible();
  // Não deve conter dados mock
  await expect(page.locator('text=Maria Silva Mock')).not.toBeVisible();
});
```

### Meta de cobertura recomendada

| Área | Meta | Atualmente |
|------|------|-----------|
| Lógica de negócio (lib/) | 90%+ | ~60% |
| Hooks (hooks/) | 70%+ | 0% |
| Componentes críticos | 50%+ | 0% |
| Edge Functions | 60%+ | 0% |
| E2E fluxos críticos | 5+ cenários | 0 |

---

## 6. Observabilidade e Métricas

**Prioridade:** MÉDIA
**Onde fazer:** Supabase Dashboard + Grafana Cloud (opcional)

### Passo 1 — Ativar pg_stat_statements

No SQL Editor do Supabase:
```sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

-- Consultar queries mais lentas:
SELECT
  query,
  calls,
  mean_exec_time::numeric(10,2) as avg_ms,
  total_exec_time::numeric(10,2) as total_ms
FROM pg_stat_statements
ORDER BY mean_exec_time DESC
LIMIT 20;
```

### Passo 2 — Ativar Log Explorer

1. Supabase Dashboard → Logs → Explorer
2. Filtre por `metadata.status >= 500` para ver erros
3. Configure alertas para funções que falharem mais de 5x em 1h

### Passo 3 — (Opcional) Grafana Cloud

1. Crie conta gratuita em https://grafana.com/products/cloud/
2. Crie um dashboard com painéis para:
   - Taxa de erro por Edge Function (fonte: Supabase logs)
   - Tempo de resposta médio do ai-agent
   - Volume de mensagens WhatsApp por hora
   - Status dos 14 cron jobs

Para enviar métricas do Supabase para Grafana, use o Log Drain:
- Supabase Dashboard → Settings → Log Drain → Adicionar destino HTTP
- URL: endpoint do Grafana Loki

### Passo 4 — Dashboard de saúde interno

O projeto já tem `HealthDashboardPage.tsx` e a Edge Function `cron-health-monitor`. Verifique que:

1. A página `/health` busca dados reais de `cron_health_status`
2. Os 14 crons aparecem com status verde/amarelo/vermelho
3. Alertas disparam se algum cron falhar por mais de 2 ciclos

---

## 7. PWA (Progressive Web App)

**Prioridade:** MÉDIA
**Impacto:** Operadores em campo não conseguem usar offline
**Onde fazer:** `vite.config.ts` + `public/`

### Passo 1 — Instalar plugin

```bash
npm install vite-plugin-pwa -D
```

### Passo 2 — Configurar no vite.config.ts

```typescript
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => ({
  // ... config existente ...
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'robots.txt'],
      manifest: {
        name: 'RecuperaCRM',
        short_name: 'RecuperaCRM',
        description: 'Sistema de Recuperação de Crédito',
        theme_color: '#1e40af',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fpbpsemgbynkwzbcpixa\.supabase\.co\/rest\/v1\/.*/i,
            handler: 'NetworkFirst',
            options: {
              cacheName: 'supabase-api',
              expiration: { maxEntries: 50, maxAgeSeconds: 300 },
            },
          },
        ],
      },
    }),
  ].filter(Boolean),
}));
```

### Passo 3 — Criar ícones

Coloque em `public/`:
- `icon-192.png` (192x192 pixels, logo do RecuperaCRM)
- `icon-512.png` (512x512 pixels)

Ferramenta gratuita para gerar: https://realfavicongenerator.net/

### Passo 4 — Testar

```bash
npm run build
npm run preview
```

Abra o Chrome DevTools → Application → Manifest. Deve mostrar o manifest configurado. O botão "Instalar" deve aparecer na barra de endereço.

---

## 8. Documentação Técnica

**Prioridade:** MÉDIA
**Onde fazer:** `docs/` na raiz + README.md

### Passo 1 — README.md completo

Substitua o README atual (71 bytes) por:

```markdown
# RecuperaCRM

Sistema de recuperação de crédito com IA conversacional.

## Stack

- Frontend: React 18 + TypeScript + Vite + Tailwind + Shadcn/UI
- Backend: Supabase (PostgreSQL + Edge Functions Deno)
- IA Conversa: Google Gemini 3 Flash Preview
- IA Documentos: Anthropic Claude Sonnet 4
- WhatsApp: Z-API
- Pagamentos: Asaas (PIX)
- Assinatura: ZapSign

## Setup Local

1. Clone o repositório
2. `npm install`
3. Copie `.env.example` para `.env` e preencha as variáveis
4. `npm run dev` — abre em http://localhost:8080
5. Para Edge Functions locais: `npx supabase start` e `npx supabase functions serve`

## Testes

- `npm run test` — testes unitários (Vitest)
- `npx playwright test` — testes E2E

## Estrutura

- `src/pages/` — 77 páginas
- `src/components/` — componentes React
- `src/hooks/` — 22 hooks customizados
- `supabase/functions/` — 61 Edge Functions
- `supabase/migrations/` — 51 migrations SQL
```

### Passo 2 — Documentação de API (Mintlify ou Docusaurus)

**Opção simples (sem ferramenta externa):**

Crie `docs/API_REFERENCE.md` documentando as Edge Functions mais importantes:

```markdown
## POST /functions/v1/ai-agent
Webhook principal do Z-API. Recebe mensagens WhatsApp.

### Headers
- Authorization: Bearer {SUPABASE_ANON_KEY}

### Body
{ "phone": "+5564999955136", "message": { "text": "oi" } }

### Response
200: { "success": true }
```

**Opção com ferramenta:**

```bash
npm install mintlify -g
mintlify init
# Seguir o wizard para gerar site de docs
```

### Passo 3 — Criar .env.example

```bash
# Copie para .env e preencha os valores
VITE_SUPABASE_URL=https://SEU_PROJETO.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=eyJ...
VITE_SUPABASE_PROJECT_ID=SEU_PROJECT_ID
```

---

## 9. Backup e Disaster Recovery

**Prioridade:** MÉDIA
**Onde fazer:** Supabase Dashboard + SQL

### Passo 1 — Verificar backups automáticos

1. Supabase Dashboard → Settings → Database → Backups
2. Confirme que "Point in Time Recovery" está ativo (plano Pro)
3. Verifique a retenção (padrão: 7 dias)

### Passo 2 — Backup manual adicional (cron)

Crie uma Edge Function `database-backup` que exporta tabelas críticas para Supabase Storage:

```sql
-- Tabelas que DEVEM ter backup:
-- debtors, debts, collection_cases, negotiations,
-- signed_agreements, asaas_payments, boletos,
-- conversation_sessions, ai_sessions
```

### Passo 3 — Documentar runbook de recovery

Crie `docs/RUNBOOK_DISASTER_RECOVERY.md`:
```markdown
## Restauração de Banco

1. Supabase Dashboard → Backups → Selecione o ponto no tempo
2. Clique em "Restore"
3. Aguarde ~5-15 min dependendo do tamanho
4. Verifique: SELECT count(*) FROM debtors;

## Restauração de Edge Functions

1. git checkout main
2. npx supabase functions deploy --all
```

---

## 10. Rate Limiting no Frontend

**Prioridade:** MÉDIA
**Onde fazer:** Hooks e componentes que fazem mutations

### Passo 1 — Usar isSubmitting em todos os formulários

Verifique cada página com formulário e garanta:
```tsx
const { handleSubmit, formState: { isSubmitting } } = useForm();

<Button type="submit" disabled={isSubmitting}>
  {isSubmitting ? "Salvando..." : "Salvar"}
</Button>
```

### Passo 2 — Expandir useIdempotentMutation

O hook `src/hooks/useIdempotentMutation.ts` já existe. Use em TODAS as mutations que chamam Edge Functions:
```tsx
const mutation = useIdempotentMutation({
  mutationFn: async (data) => {
    return supabase.functions.invoke('generate-payment', { body: data });
  },
});
```

### Passo 3 — Debounce na busca global

No `AppHeader.tsx`, a barra de busca deve ter debounce:
```tsx
import { useDeferredValue } from 'react';
// ou
import { debounce } from 'lodash'; // se instalar lodash

const debouncedSearch = useMemo(
  () => debounce((value: string) => setSearchTerm(value), 300),
  []
);
```

---

## 11. Internacionalização (i18n)

**Prioridade:** BAIXA
**Onde fazer:** `src/` inteiro (refactor gradual)

### Passo 1 — Instalar

```bash
npm install react-i18next i18next
```

### Passo 2 — Configurar

Crie `src/i18n/index.ts`:
```typescript
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import ptBR from './locales/pt-BR.json';

i18n.use(initReactI18next).init({
  resources: { 'pt-BR': { translation: ptBR } },
  lng: 'pt-BR',
  fallbackLng: 'pt-BR',
  interpolation: { escapeValue: false },
});

export default i18n;
```

### Passo 3 — Criar arquivo de traduções

Crie `src/i18n/locales/pt-BR.json`:
```json
{
  "dashboard": "Painel",
  "cases": "Casos",
  "debtors": "Devedores",
  "debts": "Dívidas",
  "negotiations": "Negociações",
  "save": "Salvar",
  "cancel": "Cancelar",
  "loading": "Carregando..."
}
```

### Passo 4 — Usar nos componentes (gradualmente)

```tsx
import { useTranslation } from 'react-i18next';

function MyComponent() {
  const { t } = useTranslation();
  return <h1>{t('dashboard')}</h1>;
}
```

**Recomendação:** Faça isso gradualmente, uma página por vez, começando pelas mais usadas.

---

## 12. Containerização com Docker

**Prioridade:** BAIXA
**Onde fazer:** Raiz do projeto

### Passo 1 — Dockerfile

Crie `Dockerfile`:
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

### Passo 2 — nginx.conf

Crie `nginx.conf`:
```nginx
server {
  listen 80;
  root /usr/share/nginx/html;
  index index.html;

  location / {
    try_files $uri $uri/ /index.html;
  }

  location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg)$ {
    expires 1y;
    add_header Cache-Control "public, immutable";
  }
}
```

### Passo 3 — docker-compose.yml

```yaml
version: '3.8'
services:
  app:
    build: .
    ports:
      - "3000:80"
    environment:
      - VITE_SUPABASE_URL=${VITE_SUPABASE_URL}
      - VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY}
```

### Passo 4 — Testar

```bash
docker compose build
docker compose up -d
# Acessar http://localhost:3000
```

---

## 13. Otimização de Bundle

**Prioridade:** BAIXA
**Onde fazer:** `vite.config.ts` + `src/App.tsx`

### Passo 1 — Analisar bundle atual

```bash
npm install rollup-plugin-visualizer -D
```

Adicione ao `vite.config.ts`:
```typescript
import { visualizer } from 'rollup-plugin-visualizer';

// No array de plugins:
visualizer({ open: true, gzipSize: true }),
```

Rode `npm run build` — vai abrir um gráfico mostrando o tamanho de cada dependência.

### Passo 2 — Lazy loading de rotas

Edite `src/App.tsx`:
```tsx
import { lazy, Suspense } from 'react';

// ANTES:
// import DebtsPage from './pages/DebtsPage';

// DEPOIS:
const DebtsPage = lazy(() => import('./pages/DebtsPage'));
const NegotiationsPage = lazy(() => import('./pages/NegotiationsPage'));
// ... repita para todas as 77 páginas

// No JSX, envolva as rotas:
<Suspense fallback={<LoadingState />}>
  <Routes>
    <Route path="/debts" element={<DebtsPage />} />
    {/* ... */}
  </Routes>
</Suspense>
```

**Impacto esperado:** Redução de 40-60% no bundle inicial, pois cada página só é carregada quando acessada.

### Passo 3 — Lighthouse

1. Abra a aplicação em produção no Chrome
2. DevTools → Lighthouse → Generate report
3. Foque em: Performance, Accessibility, Best Practices
4. Meta: Performance > 70, Accessibility > 90

---

## 14. Feature Flags

**Prioridade:** BAIXA
**Onde fazer:** Supabase (tabela) + Frontend (hook)

### Opção A — Tabela própria no Supabase (simples)

```sql
CREATE TABLE feature_flags (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  enabled BOOLEAN DEFAULT false,
  tenant_id UUID REFERENCES tenants(id), -- NULL = global
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- RLS
ALTER TABLE feature_flags ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Tenant vê suas flags" ON feature_flags
  FOR SELECT USING (tenant_id IS NULL OR tenant_id = get_user_tenant_id(auth.uid()));

-- Inserir flags iniciais
INSERT INTO feature_flags (name, enabled, description) VALUES
('voip_enabled', false, 'Habilitar módulo VoIP'),
('negativation_enabled', false, 'Habilitar negativação/protesto'),
('ai_document_analysis', true, 'Análise de documentos com Claude');
```

### Hook no frontend

Crie `src/hooks/useFeatureFlag.ts`:
```typescript
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export function useFeatureFlag(flagName: string): boolean {
  const { data } = useQuery({
    queryKey: ['feature-flag', flagName],
    queryFn: async () => {
      const { data } = await supabase
        .from('feature_flags')
        .select('enabled')
        .eq('name', flagName)
        .single();
      return data?.enabled ?? false;
    },
    staleTime: 5 * 60 * 1000, // cache 5 min
  });
  return data ?? false;
}
```

### Uso nos componentes

```tsx
function VoIPPage() {
  const voipEnabled = useFeatureFlag('voip_enabled');
  if (!voipEnabled) return <EmptyState title="VoIP em breve" />;
  return <VoIPDashboard />;
}
```

### Opção B — PostHog (mais completa)

1. Crie conta em https://posthog.com (grátis até 1M eventos/mês)
2. `npm install posthog-js`
3. Inicialize no `main.tsx`
4. Use `posthog.isFeatureEnabled('flag-name')` nos componentes
5. Benefício extra: analytics de uso incluído

---

## 15. Notificações Push

**Prioridade:** BAIXA
**Onde fazer:** Frontend + Supabase Edge Function

### Passo 1 — Firebase Cloud Messaging (FCM)

1. Crie projeto no Firebase Console (https://console.firebase.google.com)
2. Ative Cloud Messaging
3. Anote a Server Key e Sender ID

```bash
npm install firebase
```

### Passo 2 — Configurar no frontend

Crie `src/lib/firebase.ts`:
```typescript
import { initializeApp } from 'firebase/app';
import { getMessaging, getToken, onMessage } from 'firebase/messaging';

const app = initializeApp({
  apiKey: "SUA_API_KEY",
  authDomain: "SEU_PROJETO.firebaseapp.com",
  projectId: "SEU_PROJETO",
  messagingSenderId: "SEU_SENDER_ID",
  appId: "SEU_APP_ID",
});

const messaging = getMessaging(app);

export async function requestNotificationPermission() {
  const permission = await Notification.requestPermission();
  if (permission === 'granted') {
    const token = await getToken(messaging, {
      vapidKey: 'SUA_VAPID_KEY'
    });
    // Salvar token no Supabase para enviar push depois
    return token;
  }
  return null;
}

export function onForegroundMessage(callback: (payload: any) => void) {
  onMessage(messaging, callback);
}
```

### Passo 3 — Service Worker

Crie `public/firebase-messaging-sw.js`:
```javascript
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "SUA_API_KEY",
  projectId: "SEU_PROJETO",
  messagingSenderId: "SEU_SENDER_ID",
  appId: "SEU_APP_ID",
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  self.registration.showNotification(payload.notification.title, {
    body: payload.notification.body,
    icon: '/icon-192.png',
  });
});
```

### Passo 4 — Edge Function para enviar push

Crie `supabase/functions/send-push-notification/index.ts`:
```typescript
// Enviar push via FCM HTTP v1 API
const response = await fetch(
  `https://fcm.googleapis.com/v1/projects/SEU_PROJETO/messages:send`,
  {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        token: deviceToken,
        notification: {
          title: 'Caso escalado',
          body: 'O caso CASE-001 precisa de atenção humana.',
        },
      },
    }),
  }
);
```

### Casos de uso para push

- Caso escalado pela Julia (IA não conseguiu resolver)
- Pagamento recebido
- Documento assinado no ZapSign
- Cron job falhando por mais de 30 min
- SLA próximo de ser violado

---

## Ordem de Execução Recomendada

| Semana | O que fazer | Itens |
|--------|------------|-------|
| **1** | Desbloquear sistema | 1 (Secrets) + 4 (Mock data) |
| **1** | Visibilidade | 2 (Sentry) + 3 (CI/CD) |
| **2** | Qualidade | 5 (Testes) + 6 (Observabilidade) |
| **2** | Documentação | 8 (Docs) + 9 (Backup) |
| **3** | UX e performance | 7 (PWA) + 10 (Rate limit) + 13 (Bundle) |
| **4+** | Evolução | 11 (i18n) + 12 (Docker) + 14 (Flags) + 15 (Push) |

---

## Resumo de Ferramentas Necessárias

| Ferramenta | Custo | Para quê |
|-----------|-------|----------|
| Sentry | Grátis (5K eventos/mês) | Monitoramento de erros |
| GitHub Actions | Grátis (2K min/mês) | CI/CD |
| Grafana Cloud | Grátis (10K métricas) | Dashboards de métricas |
| vite-plugin-pwa | Open source | PWA |
| rollup-plugin-visualizer | Open source | Análise de bundle |
| react-i18next | Open source | Internacionalização |
| Firebase FCM | Grátis | Notificações push |
| PostHog | Grátis (1M eventos/mês) | Feature flags + analytics |
| Docker | Open source | Containerização |

**Custo total para todas as melhorias: R$ 0** (usando planos gratuitos de todas as ferramentas).
