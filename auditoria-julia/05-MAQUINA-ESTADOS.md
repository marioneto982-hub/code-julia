# 05 — Máquina de Estados (5 Fases de Negociação)

## Fases

| Fase | Nome | Modelo | Descrição |
|------|------|--------|-----------|
| 1 | Abordagem | gpt-5.4-mini | Saudação inicial, apresentação da Julia |
| 2 | CPF | gpt-5.4-mini | Confirmação de identidade via CPF |
| 3 | Dívida | gpt-5.4-mini | Apresentação da dívida, valores |
| 4 | Negociação | gpt-5.4 | Negociação de valores, parcelas, descontos |
| 5 | Fechamento | gpt-5.4 | Confirmação de dados, geração de acordo |

## Regras de Transição

- **Clamp +1**: `getNegotiationPhase()` nunca permite pular mais de uma fase por turno
- **Phase 1 determinístico**: Greeting pré-definido, sem chamada à IA
- **Phase 4+ obriga modelo premium**: routeModel() escala para gpt-5.4

## Phase 5 — Substeps

```
ADDRESS → VALUES → DONE
```

| Substep | Campo DB | O que coleta |
|---------|----------|-------------|
| ADDRESS | `aguardando_confirmacao_endereco` | Endereço completo do devedor |
| VALUES | `aguardando_confirmacao_valores` | Confirmação final dos valores acordados |
| DONE | `concluido` | Acordo fechado → gera contrato |

### Substeps Legacy (dead code no fluxo)
- `DOCUMENT` — aguardando_documento
- `DOCUMENT_CONFIRMATION` — aguardando_confirmacao_documento
- Mantidos para compatibilidade com valores já persistidos no banco

## Fluxo Phase 5 Detalhado

```
Devedor aceita proposta (Phase 4)
    ↓
Phase 5, substep ADDRESS
  → Julia pede confirmação/atualização do endereço
  → Devedor confirma → substep avança para VALUES
    ↓
Phase 5, substep VALUES
  → Julia apresenta resumo: entrada + parcelas + total
  → Devedor confirma → substep avança para DONE
    ↓
Phase 5, substep DONE
  → Insere em agreements → approval_queue (se necessário)
  → Gera contrato ZapSign → envia link para assinatura
```

## Riscos

1. **Substeps DOCUMENT/DOCUMENT_CONFIRMATION** permanecem como dead branches — se banco tiver esses valores, IA pode ficar presa
2. **Sem rollback de fase**: Se devedor mudar de ideia na Phase 5, não há mecanismo para voltar à Phase 4
3. **Phase clamp +1** é correto mas não impede regressão (fase pode cair se lógica de cálculo errar)
