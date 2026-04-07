# GUIA DE CORRECOES — RecuperaCRM
# Passo a passo cirurgico para Claude Code executar sem quebrar nada

**Data:** 02/04/2026
**Regra de ouro:** Cada passo e INDEPENDENTE. Apos cada passo, o sistema deve continuar funcionando normalmente. Se algo quebrar, pare e reverta APENAS aquele passo.

---

## ARQUIVOS QUE NUNCA DEVEM SER ALTERADOS SEM EXTREMO CUIDADO

Estes arquivos sao a espinha dorsal do sistema. Qualquer alteracao neles pode derrubar o projeto inteiro:

- `src/main.tsx` — inicializacao do Sentry e render
- `src/App.tsx` — 95 rotas + lazy loading + ProtectedRoute (NAO remover rotas, NAO mudar imports)
- `src/integrations/supabase/client.ts` — client Supabase (realtime toggle)
- `src/contexts/AuthContext.tsx` — auth + tenant_id resolution
- `supabase/functions/_shared/guardrails.ts` — guardedHandler + CORS + okResponse/errorResponse
- `supabase/functions/_shared/auth.ts` — getCallerContext + resolveEdgeTenantId
- `supabase/config.toml` — project ID + auth redirect URLs
- `vite.config.ts` — build config + chunk splitting
- `vercel.json` — SPA rewrite rule
- `package.json` — dependencias e scripts
- `CLAUDE.md` — fonte de verdade do projeto

---

## FASE 1 — LIMPEZA DE CODIGO MORTO
**Risco: ZERO (nenhum arquivo vivo depende destes)**
**Tempo estimado: 10 minutos**

### Passo 1.1 — Deletar paginas mortas

```
DELETAR: src/pages/ReportsPage.tsx
MOTIVO: A rota /reports usa EnhancedReportsPage. Este arquivo tem ZERO importacoes.
VERIFICACAO: Buscar "ReportsPage" em todo o src/. Resultado esperado: 0 hits ativos.
```

### Passo 1.2 — Deletar componentes mortos

```
DELETAR: src/components/agreements/ContractPreviewModal.tsx
MOTIVO: Zero importacoes em todo o projeto.
VERIFICACAO: grep "ContractPreviewModal" src/ — resultado esperado: 0 hits.

DELETAR: src/components/auth/PermissionGuard.tsx
MOTIVO: Substituido por ProtectedRoute. Zero importacoes.
VERIFICACAO: grep "PermissionGuard" src/ — resultado esperado: 0 hits.

DELETAR: src/components/cases/CaseNegativation.tsx
MOTIVO: Zero importacoes apesar de existirem rotas de negativacao.
VERIFICACAO: grep "CaseNegativation" src/ — resultado esperado: 0 hits.
```

### Passo 1.3 — Remover export morto do PlaceholderPages

```
ARQUIVO: src/pages/PlaceholderPages.tsx
ACAO: Remover APENAS o export "PromisesPage". MANTER o export "ContactsPage" (usado em App.tsx linhas 98-99).
VERIFICACAO: App.tsx ainda importa ContactsPageLazy. Rota /contacts ainda funciona.
CUIDADO: NAO deletar o arquivo inteiro! ContactsPage e ativo.
```

### Passo 1.4 — Deletar hooks mortos

```
DELETAR: src/hooks/useNotifications.ts
MOTIVO: Zero importacoes.

DELETAR: src/hooks/useCursorPagination.ts
MOTIVO: Zero importacoes.

MOVER PARA PASTA "archived/": src/hooks/useIdempotentMutation.ts
MOTIVO: Zero importacoes HOJE, mas tem valor estrategico para operacoes financeiras futuras.
Criar pasta src/hooks/archived/ e mover para la.
```

### Passo 1.5 — Remover exports mortos de hooks ativos

```
ARQUIVO: src/hooks/useApprovals.ts
ACAO: Remover funcoes useApprovalDetail() e useApprovalPolicies() que nunca sao importadas.
CUIDADO: MANTER todos os outros exports do arquivo (useApprovals, useApprovalActions, etc).
VERIFICACAO: grep "useApprovalDetail" src/ — resultado esperado: 0 hits apos remocao.

ARQUIVO: src/hooks/useIntegrations.ts
ACAO: Remover a constante ADAPTERS que nunca e importada.
CUIDADO: MANTER todos os hooks (useIntegrationLogs, useAdapterStatus, etc).
VERIFICACAO: grep "ADAPTERS" src/hooks/useIntegrations.ts — deve nao existir mais.
```

### Passo 1.6 — Remover funcao morta de whatsappService

```
ARQUIVO: src/services/whatsappService.ts
ACAO: NAO DELETAR formatPhoneDisplay()!!
ATENCAO CRITICA: A analise inicial disse que era morto, mas na verificacao profunda descobrimos que:
  - formatPhoneDisplay e importado em WhatsAppTestButton.tsx (linha 9)
  - formatPhoneDisplay e importado em WhatsAppSendModal.tsx (linha 7)
PORTANTO: MANTER formatPhoneDisplay. Ele e ATIVO.

ACAO REAL: Apenas verificar se maskPhone() deste arquivo conflita com lib/permissions.ts.
Se sim, escolher UM lugar canonico e redirecionar imports.
```

### Passo 1.7 — Remover funcao morta de Edge Function

```
ARQUIVO: supabase/functions/integration-hub/index.ts
ACAO: Remover funcao maskSensitiveFields() (definida mas nunca chamada).
VERIFICACAO: grep "maskSensitiveFields" neste arquivo — resultado: apenas a definicao, zero chamadas.
```

**CHECKPOINT FASE 1:** Rodar `npm run build` e `npm run lint`. Se passar, FASE 1 esta completa.

---

## FASE 2 — CONSOLIDACAO DE FUNCOES DUPLICADAS
**Risco: BAIXO (apenas mudar de onde funcoes sao importadas)**
**Tempo estimado: 30 minutos**

### Passo 2.1 — Criar lib/formatting.ts

```
CRIAR: src/lib/formatting.ts

Conteudo:

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(value);
}

export function formatPhone(phone: string): string {
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length === 11) {
    return `(${cleaned.slice(0, 2)}) ${cleaned.slice(2, 7)}-${cleaned.slice(7)}`;
  }
  if (cleaned.length === 13 && cleaned.startsWith("55")) {
    return `(${cleaned.slice(2, 4)}) ${cleaned.slice(4, 9)}-${cleaned.slice(9)}`;
  }
  return phone;
}

export function maskPhone(phone: string): string {
  if (!phone) return "";
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length >= 8) {
    return cleaned.slice(0, -4).replace(/./g, "*") + cleaned.slice(-4);
  }
  return phone;
}

VERIFICACAO: npm run build deve passar sem erro.
```

### Passo 2.2 — Substituir formatCurrency duplicados (UM ARQUIVO POR VEZ)

Para CADA arquivo abaixo, fazer a substituicao:

```
ORDEM OBRIGATORIA — um por vez, testar build entre cada:

1. src/hooks/useDashboardMetrics.ts
   - REMOVER: definicao local de formatCurrency
   - ADICIONAR: import { formatCurrency } from "@/lib/formatting";
   - VERIFICAR: npm run build

2. src/components/dashboard/DashboardKpiCards.tsx
   - REMOVER: definicao local de formatCurrency
   - ADICIONAR: import { formatCurrency } from "@/lib/formatting";
   - VERIFICAR: npm run build

3. src/components/dashboard/ActiveAIConversations.tsx
   - REMOVER: definicao local de formatCurrency
   - ADICIONAR: import { formatCurrency } from "@/lib/formatting";
   - VERIFICAR: npm run build

4. src/components/cases/CaseDocuments.tsx
   - REMOVER: definicao local de formatCurrency
   - ADICIONAR: import { formatCurrency } from "@/lib/formatting";
   - VERIFICAR: npm run build

5. src/components/cases/CasePayments.tsx
   - REMOVER: definicao local de formatCurrency
   - ADICIONAR: import { formatCurrency } from "@/lib/formatting";
   - VERIFICAR: npm run build

6. src/components/debtors/NewDebtorModal.tsx
   - REMOVER: definicao local de formatCurrency E formatPhone
   - ADICIONAR: import { formatCurrency, formatPhone } from "@/lib/formatting";
   - VERIFICAR: npm run build

7. src/pages/AgreementsPage.tsx
   - REMOVER: definicao local de formatCurrency
   - ADICIONAR: import { formatCurrency } from "@/lib/formatting";
   - VERIFICAR: npm run build

8. src/components/portfolios/AddDebtorToPortfolioModal.tsx
   - REMOVER: definicao local de formatPhone (se existir)
   - ADICIONAR: import { formatPhone } from "@/lib/formatting";
   - VERIFICAR: npm run build

NOTA: src/lib/case-pipeline.ts ja exporta formatCurrency e tem 16 arquivos que importam dele.
NAO ALTERAR case-pipeline.ts agora. Manter os dois exports (case-pipeline e formatting).
No futuro, case-pipeline pode re-exportar de formatting.
```

### Passo 2.3 — Substituir formatPhone duplicados

```
Para cada arquivo com formatPhone local:

1. src/pages/ManualCasePage.tsx — trocar por import de @/lib/formatting
2. src/pages/DebtorDetailPage.tsx — trocar por import de @/lib/formatting

VERIFICAR: npm run build apos cada arquivo.
```

### Passo 2.4 — Criar constants/status-configs.ts

```
CRIAR: src/constants/status-configs.ts

Mover para este arquivo:
- APPROVAL_STATUS_CONFIG (de hooks/useApprovals.ts)
- BOLETO_STATUS_CONFIG (de hooks/useBoletos.ts)
- LOG_STATUS_CONFIG (de hooks/useIntegrations.ts)

Em cada arquivo original, SUBSTITUIR a definicao local por:
import { APPROVAL_STATUS_CONFIG } from "@/constants/status-configs";

FAZER UM ARQUIVO POR VEZ. npm run build entre cada.
```

### Passo 2.5 — Criar constants/case-stages.ts

```
CRIAR: src/constants/case-stages.ts

export const CLOSED_STAGES = [
  "encerrado",
  "encerrado_sem_recuperacao",
  "encerrado_com_recuperacao"
] as const;

export const CLOSED_STAGES_STRING = CLOSED_STAGES.join(",");

SUBSTITUIR hardcoded strings em:
- src/pages/MassDispatchPage.tsx (buscar "encerrado,encerrado_sem")
- Qualquer outro arquivo que tenha a mesma string

npm run build entre cada alteracao.
```

**CHECKPOINT FASE 2:** Rodar `npm run build` e `npm run lint`. Se passar, FASE 2 esta completa.

---

## FASE 3 — SEGURANCA DAS EDGE FUNCTIONS (ANON_KEY → SERVICE_ROLE_KEY)
**Risco: MEDIO (alteracao de seguranca em producao)**
**Tempo estimado: 45 minutos**
**REGRA: Alterar e fazer deploy UMA funcao por vez**

### Contexto critico

O pattern correto ja existe no projeto. Exemplo do ai-agent (funciona):
```typescript
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
```

O pattern ERRADO encontrado em 15 funcoes:
```typescript
const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_ANON_KEY")!  // <— TROCAR por SERVICE_ROLE_KEY
);
```

### Passo 3.1 — Corrigir funcoes de BAIXO risco primeiro

```
Para CADA funcao abaixo, fazer EXATAMENTE esta alteracao:

TROCAR: Deno.env.get("SUPABASE_ANON_KEY")
POR:    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")

ORDEM (menor risco primeiro):

1. supabase/functions/dashboard-metrics/index.ts (linha 15)
   DEPLOY: npx supabase functions deploy dashboard-metrics --project-ref fpbpsemgbynkwzbcpixa --no-verify-jwt
   VERIFICAR: Chamar a funcao e verificar resposta 200

2. supabase/functions/generate-report/index.ts (linha 10)
   DEPLOY + VERIFICAR

3. supabase/functions/monthly-commission-report/index.ts (linha 164)
   DEPLOY + VERIFICAR

4. supabase/functions/integration-hub/index.ts (linha 117)
   DEPLOY + VERIFICAR

5. supabase/functions/document-engine/index.ts (linha 10)
   DEPLOY + VERIFICAR
```

### Passo 3.2 — Corrigir funcoes de MEDIO risco

```
6. supabase/functions/create-dialing-queue/index.ts (linha 10)
   DEPLOY + VERIFICAR

7. supabase/functions/register-post-call/index.ts (linha 10)
   DEPLOY + VERIFICAR

8. supabase/functions/initiate-call/index.ts (linha 48)
   DEPLOY + VERIFICAR

9. supabase/functions/initiate-renegotiation/index.ts (linha 10)
   DEPLOY + VERIFICAR

10. supabase/functions/parse-bank-file/index.ts (linha 62)
    DEPLOY + VERIFICAR
```

### Passo 3.3 — Corrigir funcoes de ALTO risco (afetam fluxos ativos)

```
11. supabase/functions/rollback-import-batch/index.ts (linha 10)
    DEPLOY + VERIFICAR

12. supabase/functions/approval-engine/index.ts (linha 12)
    DEPLOY + VERIFICAR

13. supabase/functions/reactivate-ai-session/index.ts (linha 14)
    ATENCAO: Este usa fallback para SUPABASE_PUBLISHABLE_KEY. Remover o fallback tambem.
    DEPLOY + VERIFICAR

14. supabase/functions/send-whatsapp/index.ts (linha 32)
    ATENCAO MAXIMA: Esta funcao esta em PRODUCAO ATIVA.
    Tambem usa fallback para SUPABASE_PUBLISHABLE_KEY.
    Alterar com cuidado. Testar envio de mensagem apos deploy.
    DEPLOY: npx supabase functions deploy send-whatsapp --project-ref fpbpsemgbynkwzbcpixa --no-verify-jwt
    VERIFICAR: Enviar mensagem teste para +5564999955136
```

**CHECKPOINT FASE 3:** Todas as 14 funcoes deployadas e respondendo 200.

---

## FASE 4 — CORRIGIR HTTP STATUS DOS WEBHOOKS
**Risco: BAIXO**
**Tempo estimado: 15 minutos**

### Passo 4.1 — voip-webhook

```
ARQUIVO: supabase/functions/voip-webhook/index.ts
ALTERAR: Onde retorna errorResponse() em validacao (linhas ~10-11, ~18)
TROCAR POR: okResponse({ ok: false, error: "descricao do erro" })
MOTIVO: Webhooks devem SEMPRE retornar 200 para evitar retries infinitos.
DEPLOY + VERIFICAR
```

### Passo 4.2 — deliver-outbound-webhook

```
ARQUIVO: supabase/functions/deliver-outbound-webhook/index.ts
ALTERAR: Return final em caso de falha
TROCAR POR: okResponse({ ok: false, error: "delivery failed" })
DEPLOY + VERIFICAR
```

**CHECKPOINT FASE 4:** Ambos webhooks retornando 200 em todos os cenarios.

---

## FASE 5 — REFATORACAO DO AI-AGENT (EXTRACAO DE MODULOS)
**Risco: ALTO (arquivo mais critico do sistema)**
**Tempo estimado: 2 horas**
**REGRA ABSOLUTA: Cada extracao e um commit separado. Testar entre cada extracao.**

### Estrategia de seguranca

O ai-agent tem 3.108 linhas. Vamos extrair APENAS funcoes PURAS (sem efeitos colaterais).
O handler principal NAO sera alterado. Apenas movemos funcoes auxiliares para _shared/.
Apos mover, o import no ai-agent substitui a definicao local.

### Passo 5.1 — Extrair phone-utils.ts

```
CRIAR: supabase/functions/_shared/phone-utils.ts

MOVER estas funcoes do ai-agent/index.ts:
- generatePhoneVariants() (linhas 220-249) — PURA
- sanitizePhone() (linhas 1766-1770) — PURA

EXPORT: export { generatePhoneVariants, sanitizePhone }

NO ai-agent/index.ts:
- REMOVER as definicoes locais dessas funcoes
- ADICIONAR NO TOPO: import { generatePhoneVariants, sanitizePhone } from "../_shared/phone-utils.ts";

VERIFICACAO:
- Buscar todas as chamadas a generatePhoneVariants no ai-agent (linhas ~1948)
- Buscar todas as chamadas a sanitizePhone no ai-agent (linhas ~1933)
- Confirmar que os tipos e parametros batem

DEPLOY: npx supabase functions deploy ai-agent --project-ref fpbpsemgbynkwzbcpixa --no-verify-jwt
TESTE: Enviar mensagem WhatsApp para devedor teste e verificar resposta.
```

### Passo 5.2 — Extrair julia-message-checkers.ts

```
CRIAR: supabase/functions/_shared/julia-message-checkers.ts

MOVER estas funcoes do ai-agent/index.ts (TODAS sao puras):
- normalizeForMatch() (linhas 754-762)
- isPositiveConfirmation() (linhas 764-784)
- containsIdentityConfirmation() (linhas 794-819)
- didOfferProposal() (linhas 821-824)
- didAskNameConfirmation() (linhas 826-829)
- didAskCpfConfirmation() (linhas 831-834)
- didPresentDebt() (linhas 836-839)
- didAskAddressConfirmation() (linhas 841-844)
- didAskValueConfirmation() (linhas 846-849)
- didRequestDocumentUpload() (linhas 851-854)
- didAskDocumentDataConfirmation() (linhas 856-859)
- didInformContractPreparation() (linhas 861-864)

TAMBEM MOVER as constantes que estas funcoes usam:
- POSITIVE_CONFIRMATIONS (Set, linhas 736-750)
- POSITIVE_EMOJI_RE (regex, linha 752)

EXPORT: Exportar todas as funcoes e constantes.

NO ai-agent/index.ts:
- REMOVER definicoes locais
- ADICIONAR: import { normalizeForMatch, isPositiveConfirmation, containsIdentityConfirmation, didOfferProposal, didAskNameConfirmation, didAskCpfConfirmation, didPresentDebt, didAskAddressConfirmation, didAskValueConfirmation, didRequestDocumentUpload, didAskDocumentDataConfirmation, didInformContractPreparation, POSITIVE_CONFIRMATIONS, POSITIVE_EMOJI_RE } from "../_shared/julia-message-checkers.ts";

DEPLOY + TESTE com mensagem WhatsApp real.
```

### Passo 5.3 — Extrair julia-phase-machine.ts

```
CRIAR: supabase/functions/_shared/julia-phase-machine.ts

MOVER do ai-agent/index.ts:
- PHASE_LABELS (linhas 671-677) — constante
- PHASE5_SUBSTEPS (linhas 23-30) — constante
- getNegotiationPhase() (linhas 679-730) — PURA
- normalizePhase5Substep() (linhas 866-869) — PURA
- inferPhase5Substep() (linhas 871-882) — PURA
- extractNegotiatedTerms() (linhas 884-898) — PURA
- buildPhase5FallbackResponse() (linhas 900-917) — PURA
- isValidPhase5Response() (linhas 919-931) — PURA

EXPORT: Exportar tudo.

NO ai-agent/index.ts:
- REMOVER definicoes locais
- ADICIONAR import correspondente

DEPLOY + TESTE com mensagem WhatsApp real.
TESTE ESPECIFICO: Enviar mensagem que confirma endereco na Fase 5.
```

### Passo 5.4 — Extrair julia-message-type.ts

```
CRIAR: supabase/functions/_shared/julia-message-type.ts

MOVER do ai-agent/index.ts:
- detectMessageType() (linhas 346-365)
- extractMessageContent() (linhas 367-385)
- extractAudioUrl() (linhas 387-393)
- extractImageUrl() (linhas 453-455)
- extractDocumentUrl() (linhas 457-472)
- classifyEmoji() (linhas 627-635)

EXPORT: Exportar tudo.

NO ai-agent/index.ts:
- REMOVER definicoes locais
- ADICIONAR import correspondente

DEPLOY + TESTE.
```

### Passo 5.5 — Extrair julia-hard-guards.ts

```
CRIAR: supabase/functions/_shared/julia-hard-guards.ts

MOVER do ai-agent/index.ts:
- DOCUMENT_PHOTO_REGEX (linha 1090)
- CPF_REQUEST_REGEX (linha 1091)
- PAYMENT_PROPOSAL_REGEX (linha 1092)
- FABRICATED_URL_REGEX (linha 1093)
- JA_PAGUEI_REGEX (linha 1094)
- routeModel() (linhas 1046-1084)
- applyHardGuards() (linhas 1096-1174)
- checkHardLimits() (linhas 1714-1735)
- validateResponse() (linhas 1744-1751)

DEPENDENCIA: applyHardGuards() usa as regex acima. Mover juntos.
DEPENDENCIA: routeModel() usa COMPLEX_INTENTS (Set, linhas 1041-1044). Mover junto.

EXPORT: Exportar tudo.

NO ai-agent/index.ts:
- REMOVER definicoes locais
- ADICIONAR import correspondente

DEPLOY + TESTE.
```

### Passo 5.6 — Extrair julia-history-utils.ts

```
CRIAR: supabase/functions/_shared/julia-history-utils.ts

MOVER do ai-agent/index.ts:
- flattenHistoryMessages() (linhas 933-940)
- formatLastMessages() (linhas 942-948)
- buildCurrentUserMessage() (linhas 950-956)
- maskCpf() (linhas 1299-1304)
- getGreeting() (linhas 1291-1297)
- arrayBufferToBase64() (linhas 474-485)
- normalizeDocumentExtraction() (linhas 537-554)
- isZapiWebhook() (linhas 1757-1764)

EXPORT: Exportar tudo.

NO ai-agent/index.ts:
- REMOVER definicoes locais
- ADICIONAR import correspondente

DEPLOY + TESTE.
```

### Resultado esperado da Fase 5

Apos todas as extracoes, o ai-agent/index.ts deve ter diminuido de ~3.108 para ~1.800-2.000 linhas.
Todas as funcoes continuam funcionando identicamente, apenas importadas de _shared/.
O handler principal (linhas 1802-3108) NAO foi alterado.

**CHECKPOINT FASE 5:** Enviar 3 mensagens de teste:
1. Mensagem de texto simples ("oi")
2. Mensagem de confirmacao ("sim, sou eu")
3. Mensagem na Fase 5 ("confirmo o endereco")
Todas devem receber resposta normalmente.

---

## FASE 6 — MOVER HARDCODED VALUES DO AI-AGENT PARA CONFIG
**Risco: BAIXO (apenas troca de constante por env var)**
**Tempo estimado: 20 minutos**

### Passo 6.1 — Model names para env vars

```
NO ai-agent/index.ts:
TROCAR:
  const MODEL_MINI = "gpt-5.4-mini";
  const MODEL_PREMIUM = "gpt-5.4";
POR:
  const MODEL_MINI = Deno.env.get("AI_MODEL_MINI") || "gpt-5.4-mini";
  const MODEL_PREMIUM = Deno.env.get("AI_MODEL_PREMIUM") || "gpt-5.4";

NOTA: O fallback para o valor atual garante que funciona sem setar as env vars.
No futuro, setar no Supabase:
  npx supabase secrets set AI_MODEL_MINI=gpt-5.4-mini AI_MODEL_PREMIUM=gpt-5.4 --project-ref fpbpsemgbynkwzbcpixa
```

### Passo 6.2 — Lock timeout para env var

```
TROCAR:
  const LOCK_TIMEOUT_MS = 30_000;
POR:
  const LOCK_TIMEOUT_MS = Number(Deno.env.get("AI_LOCK_TIMEOUT_MS")) || 30_000;
```

### Passo 6.3 — Mensagens de fallback para constantes nomeadas

```
As mensagens de fallback (linhas 18-21) ja sao constantes.
Apenas verificar que estao claras e documentadas. NAO mover para env var (sao longas demais).
```

DEPLOY + TESTE.

---

## FASE 7 — ADICIONAR TRY/CATCH NAS EDGE FUNCTIONS CRITICAS
**Risco: BAIXO (apenas adiciona protecao)**
**Tempo estimado: 30 minutos**

### Estrategia

As 32 funcoes sem try/catch ja usam `guardedHandler` que tem catch externo.
Mas funcoes com operacoes internas criticas precisam de tratamento granular.

### Passo 7.1 — Prioridade: funcoes que fazem chamadas internas

```
ARQUIVO: supabase/functions/cancel-agreement/index.ts
ACAO: Envolver as chamadas fetch para send-message (linhas 41-48, 56-63) em try/catch:

try {
  await fetch(fnUrl, { ... });
} catch (err) {
  console.error("Falha ao enviar notificacao:", err);
  // Continua — cancelamento nao deve falhar por causa de notificacao
}

DEPLOY + VERIFICAR.
```

```
ARQUIVO: supabase/functions/send-payment-link/index.ts
ACAO: Envolver chamadas Z-API (linhas 72-113) em try/catch com log:

try {
  await sendText(phone, msg);
} catch (err) {
  console.error("Falha ao enviar link pagamento:", err);
  // Log em integration_logs
  await adminClient().from("integration_logs").insert({
    function_name: "send-payment-link",
    status: "error",
    error_message: err.message,
    tenant_id
  });
}

DEPLOY + VERIFICAR.
```

### Passo 7.2 — Funcoes que devem logar erros

Para cada funcao que NAO loga em integration_logs, adicionar ao catch:
```typescript
await adminClient().from("integration_logs").insert({
  function_name: "[nome-da-funcao]",
  status: "error",
  error_message: String(err),
  tenant_id: tenantId || null
});
```

Fazer em lotes de 5, deploy + verificar entre cada lote.

---

## FASE 8 — SPLIT DE PAGINAS GRANDES (OPCIONAL, BAIXO RISCO)
**Risco: BAIXO (reorganizacao interna)**
**Tempo estimado: 1-2 horas**

### Passo 8.1 — DebtorDetailPage.tsx (842 linhas)

```
CRIAR: src/components/debtors/DebtModal.tsx
MOVER: O componente DebtModal que esta definido DENTRO de DebtorDetailPage.tsx
EXPORT: export default DebtModal
NO DebtorDetailPage: import DebtModal from "@/components/debtors/DebtModal";

npm run build + verificar que a pagina /debtors/:id carrega normalmente.
```

### Passo 8.2 — MassDispatchPage.tsx (801 linhas)

```
CRIAR: src/components/dispatch/TemplatePanel.tsx
CRIAR: src/components/dispatch/RecipientSelector.tsx
CRIAR: src/components/dispatch/DispatchProgress.tsx

Extrair os blocos de JSX correspondentes do MassDispatchPage.
Passar state via props.

npm run build + verificar que a pagina /mass-dispatch carrega.
```

### Passo 8.3 — Dividir hooks grandes

```
useCaseData.ts (37 exports) — dividir em:
- useCaseQueries.ts (queries de leitura)
- useCaseMutations.ts (mutations de escrita)
- useCaseTypes.ts (tipos e interfaces)

MANTER useCaseData.ts como re-export para nao quebrar imports existentes:
export * from "./useCaseQueries";
export * from "./useCaseMutations";
export * from "./useCaseTypes";
```

---

## FASE 9 — RESOLVER TIPO DUPLICADO
**Risco: BAIXO**
**Tempo estimado: 10 minutos**

```
ARQUIVO: src/types/index.ts
ACAO: Renomear ApprovalRequest para ApprovalRequestLegacy
VERIFICAR: grep "from.*types.*ApprovalRequest" — atualizar todos os imports

ARQUIVO: src/hooks/useApprovals.ts
ACAO: Manter ApprovalRequest como nome canonico (e a versao mais completa, v2)
```

---

## RESUMO DE VERIFICACAO FINAL

Apos completar TODAS as fases:

1. `npm run build` — deve passar sem erros
2. `npm run lint` — deve passar sem erros
3. `npm run test` — deve passar (testes existentes)
4. Acessar https://www.recuperacrm.com.br — deve carregar normalmente
5. Enviar mensagem WhatsApp para devedor teste — deve receber resposta da Julia
6. Verificar health-check: curl https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/health-check

Se TODOS passarem: sistema esta corrigido e melhorado sem perda de funcionalidade.

---

## O QUE NAO FAZER (LISTA DE PROTECAO)

- NAO alterar App.tsx (rotas)
- NAO alterar AuthContext.tsx (auth)
- NAO alterar supabase/client.ts (conexao)
- NAO alterar guardrails.ts (wrapper de todas as Edge Functions)
- NAO alterar auth.ts (seguranca de tenant)
- NAO alterar config.toml (configuracao do Supabase)
- NAO alterar o handler principal do ai-agent (linhas 1802-3108) — so extrair funcoes auxiliares
- NAO alterar a ordem dos imports no ai-agent
- NAO remover nenhuma rota do App.tsx
- NAO alterar package.json dependencies
- NAO alterar vite.config.ts
- NAO alterar vercel.json
- NAO fazer deploy de TODAS as funcoes de uma vez — uma por vez
- NAO fazer mais de uma fase por sessao se nao tiver certeza

---

*Guia gerado em 02/04/2026 — Baseado em auditoria completa com mapeamento de dependencias*
