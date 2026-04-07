# 08 — Política Comercial e Acordos

## 8.1 Constantes (deal-policy.ts)

| Parâmetro | Valor | Descrição |
|-----------|-------|-----------|
| MIN_TOTAL_PCT | 1.35 (135%) | Valor mínimo do acordo sobre o principal |
| MIN_ENTRADA_PCT | 0.10 (10%) | Entrada mínima sobre o valor acordado |
| HOLD_MAX_DAYS | 5 dias | Prazo máximo para devedor "pensar" |
| Tier 1 | até R$1.000 → 9x | Máximo de parcelas para faixa 1 |
| Tier 2 | até R$2.500 → 15x | Máximo de parcelas para faixa 2 |
| Tier 3 | acima R$2.500 → 18x | Máximo de parcelas padrão |

## 8.2 Validação de Acordos (validateDeal)

### Hard Blocks (status: "blocked")
- original_amount ausente/inválido
- total_amount ausente/inválido
- entrada_amount ausente/inválido
- num_parcelas < 1
- valor_parcela <= 0
- Incoerência matemática > R$1,00 (entrada + parcelas ≠ total)
- Data no mês atual ou inválida

### Soft Checks (status: "requires_human_review")
- Total < 135% do principal
- Entrada < 10% do total
- Parcelas acima do máximo da faixa
- Data além do próximo mês calendário

### Auto-Approved (status: "approved")
- Passa em todos os checks

## 8.3 Fluxo de Acordo

```
Phase 5 substep DONE
    ↓
INSERT agreements (status: "pending")
    ↓
validateDeal() → status?
    ↓
  "approved" → generate-agreement Edge Function
    ↓
  "requires_human_review" → approval_queue (humano revisa)
    ↓
  "blocked" → rejeita, volta para negociação
    ↓
generate-agreement → PDF confissão de dívida
    ↓
send-to-zapsign → cria documento + signers
    ↓
zapsign-webhook → atualiza status (signed, refused, expired)
```

## Riscos

1. **Política não configurável por tenant** — todos os credores usam mesmos limites
2. **HOLD_MAX_DAYS** definido mas não referenciado no ai-agent (dead constant)
3. **Tolerância de R$1,00** na coerência pode ser insuficiente para acordos grandes
4. **Sem audit trail** de quem aprovou acordos na fila de revisão
