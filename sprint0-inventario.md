# Sprint 0 — Inventário
## Status: CONCLUÍDO
## Data início: 04/04/2026
## Data conclusão: 04/04/2026

---

## Arquivos mapeados

| Arquivo | Linhas | O que faz |
|---|---|---|
| ImportWizardPage.tsx | 521 | Wizard 8 etapas — upload, mapeamento, validação, dedup, estratégia, revisão, processamento, relatório |
| ImportParcelasPage.tsx | 755 | Importação de parcelas com chunking de 500 linhas e reconciliação final |
| import-utils.ts | 351 | Validação, dedup, quality scoring, autoMap de colunas |
| import-parcelas-expectations.ts | 190 | Regex de colunas da A Econômica, filtro de totais |
| api-import-cases local | 115 | Versão simplificada — DESATUALIZADA em relação à produção |
| rollback-import-batch local | 70 | Rollback incompleto — não reverte devedores nem dívidas |

---

## Versão em produção vs. repositório

| Função | Versão produção | Versão local | Situação |
|---|---|---|---|
| api-import-cases | v34 (01/04/2026) | 115 linhas | DESATUALIZADO |
| rollback-import-batch | Não verificado | 70 linhas | A verificar |

---

## Gaps frontend vs edge (versão local)

| Ponto | Frontend envia | Edge local espera | Gap |
|---|---|---|---|
| Autenticação | JWT do usuário | API Key hasheada | CRÍTICO |
| Formato payload | cases[] ou rows[] | Só cases[] | CRÍTICO |
| Idempotência chunks | import_batch_id propagado | Ignora — cria batch novo | CRÍTICO |
| Resposta | Campos ricos (ok, success_count, reconciliation_ok) | Resposta simples | PARCIAL |

---

## Riscos identificados

1. Repositório desatualizado — alteração local pode sobrescrever funcionalidade que só existe em produção
2. Rollback não reverte devedores nem dívidas
3. Rollback não verifica ai_sessions, asaas_payments antes de deletar casos
4. Edge local de 115 linhas não tem suporte a parcelas

---

## Critério de saída — CUMPRIDO

- Sabemos o que está em produção vs. repositório
- Sabemos o que cada arquivo faz
- Sabemos onde estão os gaps
- Sabemos os riscos antes de qualquer mudança
- test-fixtures/importacao/ criado

---

## Descoberta do download — Sprint 1 começa aqui

A versão real de produção (813 linhas) já resolve os gaps críticos:
- Auth: resolveTenant() aceita JWT (getCallerContext) e fallback API Key
- Formato: detectParcelasFormat() no servidor — aceita rows[] e cases[]
- Mapeamento: normaliseRow() com COLUMN_MAP idêntico ao frontend
- Chunking: MAX_ROWS_PER_REQUEST = 500, import_batch_id propagado entre chunks
- Reconciliação: runReconciliation() via RPC import_batch_debt_stats
- Criação real: insere em debtors, debts, collection_cases (não é staging)
- Formato cases[] legado: desabilitado (retorna erro 400)

### Diferenças rollback-import-batch (produção vs local)
- Linha 11: produção usa SUPABASE_ANON_KEY, local usava SUPABASE_SERVICE_ROLE_KEY (bug de segurança)
- Resto idêntico (70 linhas)

---

## Sprint 1 — CONCLUÍDA (04/04/2026)

### O que foi feito
- ImportWizardPage.tsx: unificado para sempre enviar rows[] em vez de cases[]
- Removed: looksLikeParcelasHeaders(), payloadCases, branch duplo
- ImportParcelasPage.tsx: verificada — já enviava rows[] corretamente
- Commit: 819d660

### Impacto
- Planilhas genéricas (não-parcelas) agora funcionam em produção
- Wizard usa mesmo contrato da edge: rows[] + finalize + options

### O que ainda resta (Sprint 2)
- Rollback incompleto: não reverte debtors nem debts
- Rollback não verifica ai_sessions, asaas_payments
- ASAAS_WEBHOOK_SECRET não configurado
