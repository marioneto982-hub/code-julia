# 01 — Arquitetura Geral do Sistema Julia IA

## Stack

| Camada | Tecnologia |
|--------|-----------|
| Frontend | React 18 + TypeScript + Vite + Tailwind + Shadcn/UI |
| Backend | Supabase Edge Functions (Deno runtime) |
| Banco | PostgreSQL (Supabase) |
| IA Conversa | OpenAI GPT (gpt-5.4-mini / gpt-5.4) via API direta |
| IA Documentos | Anthropic Claude claude-sonnet-4-20250514 (análise PDF) |
| WhatsApp | Z-API (send-text, webhook) |
| Assinatura | ZapSign (geração + webhook de status) |

## Fluxo Principal

```
[Frontend] → Dispatch Modal → POST /ai-agent (internal API)
                                    ↓
                          __SYSTEM_INITIATE__
                                    ↓
                    Greeting Phase 1 → sendWhatsApp()
                                    ↓
                    [Devedor responde via WhatsApp]
                                    ↓
                    Z-API webhook → POST /ai-agent (webhook path)
                                    ↓
                    Normalização → Classificação → Memória
                                    ↓
                    Consulta IA (se ambíguo) → Geração Resposta
                                    ↓
                    Hard Guards → Validação → sendWhatsApp()
                                    ↓
                    [Loop até acordo ou handoff humano]
```

## Arquivos Principais

| Arquivo | Linhas | Função |
|---------|--------|--------|
| `ai-agent/index.ts` | 3.202 | Monólito principal — TODO o processamento IA |
| `_shared/julia-memory.ts` | 154 | Memória de curto prazo da conversa |
| `_shared/julia-understanding.ts` | 121 | Entendimento estruturado da mensagem |
| `_shared/julia-consult-decision.ts` | 109 | Decisão de consultar IA antes de responder |
| `_shared/julia-ai-consult.ts` | 136 | Consulta IA para cenários ambíguos |
| `_shared/julia-fallback.ts` | 106 | Respostas seguras de fallback |
| `_shared/julia-hybrid-ai.ts` | 136 | Roteamento Gemini/Claude (NÃO USADO — dead code) |
| `_shared/deal-policy.ts` | 203 | Política comercial centralizada |
| `_shared/message-normalizer.ts` | 216 | Normalização de abreviações brasileiras (~120) |
| `_shared/guardrails.ts` | 313 | Idempotência, CORS, logging, validação |

## Modelo Dual de Sessão

- **`ai_sessions`** — rastreamento IA (fase, status, histórico de mensagens)
- **`conversation_sessions`** — controle de estado e locking atômico (30s auto-release)

## Secrets em Uso

ANTHROPIC_API_KEY, ENCRYPTION_KEY, OPENAI_API_KEY, ZAPI_INSTANCE_ID, ZAPI_TOKEN, ZAPI_CLIENT_TOKEN, ZAPSIGN_API_TOKEN, ZAPSIGN_WEBHOOK_TOKEN, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
