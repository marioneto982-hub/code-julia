# 09 — Frontend — Componentes AI/Julia

## 9.1 JuliaDispatchModal.tsx (375 linhas)

**Caminho:** `src/components/agent-config/JuliaDispatchModal.tsx`

**O que faz:**
- Modal para operador disparar Julia em lote por carteira
- Busca carteiras ativas: `.neq("status", "arquivada")`
- Conta casos por carteira: `.in("portfolio_id", portfolioIds)`
- Envia POST para cada caso com `__SYSTEM_INITIATE__`
- Detecta falha: verifica `data.ok === false`

**Correção aplicada (sessão anterior):**
- Antes usava `.is("deleted_at", null)` — campo não existe
- Corrigido para `.neq("status", "arquivada")`

## 9.2 ActiveAIConversations

**O que faz:**
- Lista conversas IA ativas em tempo real
- Usa `negotiation_phase` do banco

**⚠️ Inconsistência detectada:**
- `ActiveAIConversations` lê campo `negotiation_phase`
- `JuliaDispatchModal` lê campo `current_phase`
- Podem ser o mesmo campo com alias, ou campos diferentes → verificar schema

## 9.3 Outros Componentes Relacionados

| Componente | Função |
|-----------|--------|
| `AIAgentConfig` | Configuração de parâmetros da Julia |
| `ConversationHistory` | Histórico de conversa com devedor |
| `AgentMonitor` | Monitoramento de sessões IA ativas |
| `ApprovalQueue` | Fila de aprovação de acordos |

## Riscos Frontend

1. **Inconsistência de campos** (`negotiation_phase` vs `current_phase`) pode causar display errado
2. **Sem debounce** no dispatch em lote — se operador clicar 2x, pode duplicar
3. **Sem limite de batch** — dispatch de 1000+ casos pode sobrecarregar edge function
4. **Toast de erro genérico** — não diferencia entre falha de auth, telefone inválido, etc.
