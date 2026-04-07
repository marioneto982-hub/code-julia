# 06 — Classificador, Prompts e Model Routing

## 6.1 Classificador (classifyMessage — linha 1182)

**Método:** OpenAI Function Calling
**Modelo:** Roteado por routeModel() (mini ou premium)

### 16 Intents Suportados
1. `greeting` — saudação
2. `identity_confirmation` — confirma CPF/nome
3. `identity_denial` — nega identidade
4. `debt_acknowledgment` — reconhece dívida
5. `debt_denial` — nega/contesta dívida
6. `payment_claim` — alega já ter pago
7. `negotiation_request` — quer negociar
8. `promise_to_pay` — promete pagar
9. `hardship_claim` — dificuldade financeira
10. `human_request` — pede atendente humano
11. `hostility` — tom hostil
12. `irritation` — tom irritado
13. `legal_threat` — ameaça legal
14. `out_of_policy_request` — pedido fora da política
15. `question` — pergunta genérica
16. `unclear` — intenção não identificada

### 5 Sentimentos
- positive, neutral, negative, hostile, distressed

### 11 Subtexts
- receptivo, hesitante, desconfiado, irritado, desesperado, indiferente, cooperativo, agressivo, confuso, ansioso, resignado

## 6.2 Model Routing (routeModel — linha 1042)

```
Fases 1-3: MODEL_MINI (gpt-5.4-mini)
Fases 4+:  MODEL_PREMIUM (gpt-5.4)
Handoff:   tier "humano" (não chama IA)
```

**Critérios de escalação para premium:**
- Phase >= 4
- Sentiment hostile/distressed
- Flags: contestouDivida, pediuHumano

**Critérios de handoff humano:**
- Flag pediuHumano + intent human_request
- Hard limit de tentativas excedido

## 6.3 System Prompts (buildSystemPrompt — linha 1292)

Cada fase tem prompt específico com:
- Persona Julia (empática, profissional, brasileira)
- Missão da fase (ex: Phase 2 = confirmar CPF)
- Regras de comportamento (não inventar, não mentir, não prometer)
- Contexto do caso (credor, valor, dívida)
- Memória do devedor (flags, recusas, ofertas anteriores)
- Policy de negociação (limites de desconto e parcelas)

### Phase 5 Substep Blocks
- Cada substep injeta bloco adicional no prompt
- ADDRESS: instruções para coletar endereço completo
- VALUES: instruções para apresentar resumo e pedir confirmação

## Riscos

1. **Modelo `gpt-5.4-mini` / `gpt-5.4`**: Verificar se esses IDs existem na OpenAI — podem ter sido renomeados
2. **Prompts em português**: Eficácia pode variar entre modelos — não há A/B testing
3. **Sem versionamento de prompts**: Alterações no prompt não são rastreadas
4. **Classificador depende de function calling**: Se OpenAI mudar schema, quebra silenciosamente
