# Analysis framework

Use este framework quando o pedido estiver ambíguo ou misturar bug, arquitetura e produto.

## 1. separar o problema
Classifique em uma ou mais categorias:
- funcionalidade quebrada
- comportamento inconsistente
- performance / lentidão
- risco de dados
- risco financeiro
- risco operacional
- lacuna de produto
- dívida técnica estrutural

## 2. localizar a origem
Pergunte internamente onde a verdade do fluxo deveria morar:
- ui
- api / função
- banco
- motor de decisão
- orquestrador de ia
- fila / job
- dashboard / métrica

## 3. mapear falhas de contrato
Verifique se existem contratos explícitos para:
- entradas válidas
- estados possíveis
- erros esperados
- retries
- deduplicação
- auditoria
- outputs estruturados

## 4. desenhar resposta útil
Entregar sempre algo acionável em uma destas formas:
- hipótese mais provável
- plano de investigação curto
- sequência de correção
- backlog priorizado
- blindagens preventivas

## 5. pensar um passo à frente
Para cada solução proposta, verificar:
- o que pode quebrar junto
- o que fica mais caro depois
- o que precisa de telemetria
- o que precisa de teste automatizado
- o que precisa de fallback manual
