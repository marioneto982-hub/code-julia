# 04 — Fluxo de Dispatch e Webhook

## 4.1 Dispatch (Frontend → AI Agent)

```
JuliaDispatchModal.tsx
    ↓
POST /functions/v1/ai-agent
  Headers: Authorization: Bearer <JWT>, Content-Type: application/json
  Body: { type: "internal_api", action: "__SYSTEM_INITIATE__", case_id, debtor_id, tenant_id }
    ↓
ai-agent/index.ts (linha ~1788)
  → Verifica path "/internal" → valida JWT via supabase.auth.getUser()
  → Roteia action "__SYSTEM_INITIATE__"
    ↓
Handler __SYSTEM_INITIATE__ (linha ~2034)
  → Busca caso + devedor no banco
  → Gera greeting determinístico Phase 1
  → sendWhatsApp(phone, greeting)
  → Se ok: grava ai_sessions, conversation_messages, atualiza case
  → Se falha: retorna { ok: false, error: "..." }
    ↓
Frontend verifica data.ok === false → mostra toast de erro
```

## 4.2 Webhook Z-API (Devedor → AI Agent)

```
Z-API envia POST /functions/v1/ai-agent
  Body: { phone, message: { text, ... }, isGroup, ... }
    ↓
ai-agent/index.ts (linha ~1788)
  → Detecta ausência de "/internal" → trata como webhook
  → Ignora mensagens de grupo (isGroup)
  → Idempotência: verifica se messageId já processado (5 min TTL)
    ↓
Phone Lookup (linha ~224)
  → generatePhoneVariants(phone) → busca em debtors (exact + LIKE)
  → Se não encontra: retorna FALLBACK_UNIDENTIFIED
    ↓
Session Management (linha ~2130)
  → getOrCreateConversationSession() com lock atômico
  → Busca/cria ai_sessions
  → Verifica restart (24h + greeting) → pode resetar sessão
    ↓
Core Processing Pipeline
  → normalizeMessage() → classifyMessage() → buildUnderstanding()
  → buildShortTermMemory() → shouldConsultAiAgent()
  → Se consulta: consultAiAgentBeforeReply()
  → Se fallback necessário: getSafeFallback()
  → Senão: buildSystemPrompt() → generateResponse()
  → applyHardGuards() → validateResponse() (8 checks)
  → sendWhatsApp(phone, response)
  → Grava conversation_messages, atualiza fase
```

## 4.3 Sessão e Locking

- **Lock atômico**: UPDATE conversation_sessions SET locked_at = now() WHERE locked_at IS NULL OR locked_at < now() - 30s
- **Auto-release**: 30s timeout — se função crashar, lock expira automaticamente
- **Risco**: Entre acquire e release, crash = 30s de mensagens ignoradas/enfileiradas

## 4.4 Busca de Devedor por Telefone

```typescript
generatePhoneVariants("5564999955136") →
  ["5564999955136", "64999955136", "+5564999955136", "055564999955136"]
```
- Busca 1: match exato em `debtors.phone`
- Busca 2: LIKE match se exato falhar
- **Risco**: Se devedor tem 2 números ou número mudou, não encontra
