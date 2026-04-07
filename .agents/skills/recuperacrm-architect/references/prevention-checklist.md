# Prevention checklist

Aplique este checklist ao propor correções ou novas construções no RecuperaCRM.

## fluxos críticos
- Existe fonte única de verdade?
- Existe idempotência onde há escrita ou processamento repetível?
- Existe rollback ou retry controlado?
- Existe tratamento de timeout?
- Existe correlação entre evento, usuário, sessão e operação?

## autenticação e autorização
- Sessão expirada tem tratamento claro?
- Permissões estão concentradas e auditáveis?
- O frontend não está assumindo acesso que deveria ser validado no servidor?

## observabilidade
- Há logs com contexto suficiente?
- Há métricas de erro, latência e volume?
- Há alertas para falhas silenciosas?
- Há trilha de auditoria para ações críticas?

## frontend e experiência
- Existem estados de loading, empty e error?
- O usuário entende o que ocorreu e o que fazer?
- O fluxo evita duplicidade de ação e clique?

## banco e integrações
- Há validação de schema e contrato?
- Existem constraints adequadas?
- O sistema tolera concorrência?
- Há proteção contra duplicidade e gravação parcial?

## ia e orquestração
- O output tem formato verificável?
- Há validação antes de persistir ou executar?
- Existem guardrails para evitar instruções contraditórias?
- O estado de conversa é explícito e recuperável?

## deploy
- Variáveis de ambiente estão completas?
- Existe checklist pré-deploy?
- Existe validação pós-deploy?
- Há feature flag ou rollout gradual quando o risco é alto?
