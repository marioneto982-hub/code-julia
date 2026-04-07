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
 * - Na etapa 1 não havia emissão no provedor; paid / overdue / cancelled /
 *   refunded seguem fora do fluxo local. A transição draft → pending é a etapa 2.1
 *   (função emit-case-charge), não a criação local.
 * - Atraso operacional nesta etapa é tratado como DERIVADO DO CALENDÁRIO:
 *   comparar due_date (data civil) com “hoje” em America/Sao_Paulo. Isso alimenta
 *   métricas/UX (“em atraso no calendário”) sem depender do status overdue
 *   persistido.
 * - draft vs pending (sem ambiguidade):
 *   - draft = cobrança planejada localmente, ainda não emitida no provedor.
 *   - pending = cobrança emitida no provedor (etapa 2.1+), “no ar”, aguardando
 *     pagamento (não usar pending na criação local — só após emissão).
 *
 * ---------------------------------------------------------------------------
 * Etapa 2.1 — emissão real (case_charges → Asaas PIX)
 * ---------------------------------------------------------------------------
 * - Transição implementada: draft → pending (via Edge Function emit-case-charge).
 * - Referência externa: provider = "asaas", provider_charge_id = id da cobrança no Asaas;
 *   invoice_url / pix_* preenchidos quando disponíveis; metadata.asaas_external_reference
 *   e metadata.emit_issued_at para auditoria.
 * - Status "generated" permanece no CHECK do banco para fluxos futuros (ex.: emitir sem
 *   PIX / fila de envio); nesta etapa a emissão completa vai direto para pending.
 *
 * ---------------------------------------------------------------------------
 * Etapa 2.2+ — reconciliação / webhook / quitado (fora do escopo 2.1)
 * ---------------------------------------------------------------------------
 * - Transições paid, overdue persistido, cancelled, refunded; vínculo opcional com
 *   asaas_payments e payment-webhook.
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
