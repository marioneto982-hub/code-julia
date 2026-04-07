# 02 — AI Agent Core (index.ts — 3.202 linhas)

## Mapa de Seções

| Linhas | Seção | Descrição |
|--------|-------|-----------|
| 1-55 | Imports & Types | Importa 7 módulos shared, define tipos ModelTier, HardGuardViolation |
| 57-92 | Z-API Helpers | `zapiBaseUrl()`, `zapiHeaders()`, `sendWhatsApp()` |
| 93-230 | Session Locking | `getOrCreateConversationSession()` — lock atômico com 30s timeout |
| 224-342 | Phone Lookup | `generatePhoneVariants()` — normalização +55, busca exact + LIKE |
| 344-628 | Message Processing | Detecção tipo (texto/áudio/documento), transcrição Whisper, análise PDF Anthropic |
| 632-670 | Classificação Emoji | Regex positive/negative/doubt/neutral + restart detection (24h+greeting) |
| 673-735 | Phase Engine | `getNegotiationPhase()` — clamp para max phase+1, nunca pula fase |
| 735-870 | Confirmação | 50+ variantes de confirmação positiva, patterns de identidade, helpers Phase 5 |
| 935-960 | History | Flatten de histórico, formatação de mensagens |
| 963-1040 | OpenAI Wrapper | `callOpenAI()` — retry automático, timeout configurável |
| 1042-1089 | Model Router | `routeModel()` — mini (fases 1-3) / premium (4+) / humano |
| 1091-1176 | Hard Guards | `applyHardGuards()` — 5 regras ativas (GUARD 1,2,3,6,8) |
| 1182-1287 | Classifier | `classifyMessage()` — OpenAI function calling, 16 intents, 5 sentiments |
| 1292-1557 | System Prompt | `buildSystemPrompt()` — prompts por fase + substeps Phase 5 |
| 1563-1650 | Generation | `generateResponse()` — memória do devedor + injeção de recusas |
| 1652-1694 | Handoff | Geração de resumo para transferência humano |
| 1700-1782 | Validation | Hard limits, termos proibidos, detecção webhook |
| 1788-2001 | Entry Point | `Deno.serve()` — roteamento webhook vs API interna com JWT |
| 2034-2128 | Initiate | `__SYSTEM_INITIATE__` — greeting Phase 1 determinístico |
| 2130-2283 | Core Loop | Sessão lookup/create, restart detection, time limit |
| 2839-3012 | Validator | Pipeline 8 checks pós-geração |
| 3068-3101 | Promises | Detecção de promessas + Google Calendar |
| 3103-3179 | State Update | Avanço de fase e progressão de substep |

## Riscos Identificados

1. **Monólito de 3.202 linhas** — dificulta manutenção, testing, code review
2. **Models hardcoded**: `gpt-5.4-mini` e `gpt-5.4` como fallback — verificar validade
3. **Lock leak**: Se a função crashar entre acquire e release do lock, fica travado 30s
4. **Gaps nos Hard Guards**: GUARD_4, GUARD_5, GUARD_7 referenciados mas não implementados
5. **Sem retry no sendWhatsApp()**: Uma falha = mensagem perdida sem reenvio
6. **routeModel() duplica lógica** do julia-hybrid-ai.ts (que não é importado)
