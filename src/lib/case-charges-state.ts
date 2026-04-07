/**
 * Gestão de Cobranças — máquina de estados (contrato persistido no PostgreSQL + significado por etapa).
 *
 * ---------------------------------------------------------------------------
 * O que é persistido (coluna `status` em `case_charges`)
 * ---------------------------------------------------------------------------
 * Valores permitidos no schema: draft, generated, pending, paid, overdue,
 * cancelled, refunded. Isto é a “fonte de verdade” gravada no banco.
 *
 * ---------------------------------------------------------------------------
 * Etapa 1 — MVP local (somente planejamento interno, sem gateway)
 * ---------------------------------------------------------------------------
 * - Único status que a UI grava ao criar cobrança: draft (ver
 *   CASE_CHARGE_STATUS_INITIAL_LOCAL).
 * - Não há transições implementadas no app para generated / pending / paid /
 *   overdue nesta etapa. Nada disso deve ser interpretado como “já existe fluxo”.
 * - Atraso operacional nesta etapa é tratado como DERIVADO DO CALENDÁRIO:
 *   comparar due_date (data civil) com “hoje” em America/Sao_Paulo. Isso alimenta
 *   métricas/UX (“em atraso no calendário”) sem depender do status overdue
 *   persistido.
 * - draft vs pending (sem ambiguidade):
 *   - draft = cobrança planejada localmente, ainda não emitida no provedor.
 *   - pending = reservado para etapa 2: cobrança emitida / “no ar”, aguardando
 *     pagamento (não usar pending na criação local).
 *
 * ---------------------------------------------------------------------------
 * Etapa 2 — integração / automações (fora do escopo atual)
 * ---------------------------------------------------------------------------
 * - Transições para generated, pending, paid, overdue, cancelled, refunded.
 * - Status overdue PERSISTIDO passa a fazer sentido quando o produto quiser
 *   espelhar “vencida” vinda do provedor ou de regras dedicadas; até lá, no
 *   MVP, o atraso visível por métrica é o do calendário (due_date), não este
 *   campo.
 *
 * CASE_CHARGE_OPEN_PIPELINE_STATUSES: cobranças ainda na carteira operacional
 * (não quitadas / não canceladas / não estornadas). Usado nas queries de
 * métricas em conjunto com filtros em due_date.
 */

export const CASE_CHARGE_STATUS_INITIAL_LOCAL = "draft" as const;

/** Status em aberto na fila operacional — usado com `due_date` nas métricas dos cards. */
export const CASE_CHARGE_OPEN_PIPELINE_STATUSES = [
  "draft",
  "generated",
  "pending",
  "overdue",
] as const;
