import { useState, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, Search, Zap, Users, AlertTriangle } from "lucide-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/formatting";
import { canPerformAction } from "@/lib/permissions";
import { isJuliaDispatchDeliveryIncomplete, isJuliaEnvelopeFailure, parseAiAgentResponseBody } from "@/lib/julia/aiAgentContract";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const DISPATCH_BATCH_LIMIT = 50;
/** Sessão ativa só bloqueia disparo se houver atividade recente (equivale a “updated_at” + fallbacks). */
const ACTIVE_SESSION_BLOCK_MS = 30 * 60 * 1000;
const BLOCKED_PORTFOLIO_STATUSES = new Set(["arquivada", "inativa", "suspensa", "cancelada"]);
const DISPATCH_ALLOWED_ROLES = new Set(["super_admin", "tenant_admin", "supervisor", "operator"] as const);

interface Portfolio {
  id: string;
  name: string;
  case_count: number;
  total_value: number;
}

interface DebtorRow {
  case_id: string;
  debtor_name: string;
  debtor_cpf: string;
  /** Valor exibido: soma de debts ativas quando existir; senão total_current_balance / total_debt do caso. */
  display_total: number;
  /** true quando display_total veio da soma em `debts`. */
  debt_from_ledger: boolean;
  ai_phase: number | null;
  ai_status: string | null;
  /** Sessão active com atividade nos últimos 30 min (updated_at ou fallbacks) — bloqueia seleção. */
  ai_busy_recent: boolean;
}

export function JuliaDispatchModal({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { tenantId, role } = useAuth();
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string | null>(null);
  const [selectedCases, setSelectedCases] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  const { data: portfolios, isLoading: loadingPortfolios, error: errorPortfolios } = useQuery({
    queryKey: ["dispatch-portfolios", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await (supabase as any)
        .from("client_portfolios")
        .select("id, name, status")
        .eq("tenant_id", tenantId)
        .neq("status", "arquivada")
        .order("name");
      if (error) throw error;

      const eligiblePortfolios = (data || []).filter((p: any) => !BLOCKED_PORTFOLIO_STATUSES.has((p.status || "").toLowerCase()));
      if (!eligiblePortfolios.length) return [];

      const portfolioIds = eligiblePortfolios.map((p: any) => p.id);
      const { data: casesData } = await (supabase as any)
        .from("collection_cases")
        .select("portfolio_id, total_debt")
        .in("portfolio_id", portfolioIds)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null);

      const countsMap: Record<string, { count: number; total: number }> = {};
      for (const c of casesData || []) {
        if (!countsMap[c.portfolio_id]) countsMap[c.portfolio_id] = { count: 0, total: 0 };
        countsMap[c.portfolio_id].count++;
        countsMap[c.portfolio_id].total += c.total_debt || 0;
      }

      return eligiblePortfolios.map((p: any) => ({
        id: p.id,
        name: p.name,
        case_count: countsMap[p.id]?.count || 0,
        total_value: countsMap[p.id]?.total || 0,
      })) as Portfolio[];
    },
    enabled: open && !!tenantId,
  });

  const { data: debtors, isLoading: loadingDebtors, error: errorDebtors } = useQuery({
    queryKey: ["dispatch-debtors", tenantId, selectedPortfolioId],
    queryFn: async () => {
      if (!tenantId || !selectedPortfolioId) return [];
      const { data, error } = await (supabase as any)
        .from("collection_cases")
        .select("id, total_debt, total_current_balance, stage, debtor_id, debtors(name, document_number)")
        .eq("portfolio_id", selectedPortfolioId)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;

      const caseIds = (data || []).map((c: any) => c.id);
      const debtorIds = [...new Set((data || []).map((c: any) => c.debtor_id).filter(Boolean))] as string[];

      const debtSumByDebtor: Record<string, number> = {};
      if (debtorIds.length > 0) {
        const { data: debtRows, error: debtErr } = await (supabase as any)
          .from("debts")
          .select("debtor_id, total_amount")
          .in("debtor_id", debtorIds)
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .not("status", "in", "(paga,cancelada,prescrita)");
        if (debtErr) throw debtErr;
        for (const row of debtRows || []) {
          const id = row.debtor_id as string;
          debtSumByDebtor[id] = (debtSumByDebtor[id] || 0) + Number(row.total_amount || 0);
        }
      }

      const sessionsMap: Record<string, {
        phase: number;
        status: string;
        busyRecent: boolean;
      }> = {};
      if (caseIds.length > 0) {
        const baseSessFields =
          "case_id, negotiation_phase, current_phase, status, created_at, started_at, last_reactivation_at";
        let sessionsResp = await (supabase as any)
          .from("ai_sessions")
          .select(`${baseSessFields}, updated_at`)
          .in("case_id", caseIds)
          .eq("status", "active");
        if (sessionsResp.error) {
          sessionsResp = await (supabase as any)
            .from("ai_sessions")
            .select(baseSessFields)
            .in("case_id", caseIds)
            .eq("status", "active");
        }
        if (sessionsResp.error) throw sessionsResp.error;
        const sessions = sessionsResp.data;
        const now = Date.now();
        for (const s of sessions as any[] || []) {
          const lastMs = aiSessionLastActivityMs(s);
          const busyRecent = lastMs > 0 && now - lastMs < ACTIVE_SESSION_BLOCK_MS;
          sessionsMap[s.case_id] = {
            phase: s.negotiation_phase ?? s.current_phase,
            status: s.status,
            busyRecent,
          };
        }
      }

      return (data || []).map((c: any) => {
        const ledger = debtSumByDebtor[c.debtor_id];
        const hasLedger = ledger !== undefined && Number(ledger) > 0;
        const fallbackCase = Number(c.total_current_balance) || Number(c.total_debt) || 0;
        const display_total = hasLedger ? Number(ledger) : fallbackCase;
        const sess = sessionsMap[c.id];
        return {
          case_id: c.id,
          debtor_name: c.debtors?.name || "Sem nome",
          debtor_cpf: maskCpf(c.debtors?.document_number || ""),
          display_total,
          debt_from_ledger: hasLedger,
          ai_phase: sess?.phase ?? null,
          ai_status: sess?.status ?? null,
          ai_busy_recent: !!sess?.busyRecent,
        };
      }) as DebtorRow[];
    },
    enabled: !!selectedPortfolioId && !!tenantId,
  });

  const filteredDebtors = useMemo(() => {
    if (!debtors) return [];
    if (!search.trim()) return debtors;
    const q = search.toLowerCase();
    return debtors.filter(
      (d) => d.debtor_name.toLowerCase().includes(q) || d.debtor_cpf.includes(q)
    );
  }, [debtors, search]);

  const canDispatch = DISPATCH_ALLOWED_ROLES.has((role || "") as any) && canPerformAction(role, "negotiations", "create");
  const selectableDebtors = useMemo(() => filteredDebtors.filter((d) => !d.ai_busy_recent), [filteredDebtors]);
  const blockedDebtors = useMemo(() => filteredDebtors.filter((d) => d.ai_busy_recent), [filteredDebtors]);

  const toggleCase = (caseId: string) => {
    const debtor = filteredDebtors.find((item) => item.case_id === caseId);
    if (!debtor || debtor.ai_busy_recent || !canDispatch) return;
    setSelectedCases((prev) => {
      const next = new Set(prev);
      if (next.has(caseId)) next.delete(caseId);
      else next.add(caseId);
      return next;
    });
  };

  const selectAll = () => {
    const ids = selectableDebtors.slice(0, DISPATCH_BATCH_LIMIT).map((d) => d.case_id);
    setSelectedCases(new Set(ids));
    if (selectableDebtors.length > DISPATCH_BATCH_LIMIT) {
      toast.warning(`Seleção limitada a ${DISPATCH_BATCH_LIMIT} devedores por lote.`);
    }
  };

  const clearSelection = () => setSelectedCases(new Set());

  const selectedDebtorNames = useMemo(
    () => (debtors || []).filter((d) => selectedCases.has(d.case_id)).map((d) => d.debtor_name),
    [debtors, selectedCases]
  );

  const dispatch = useMutation({
    mutationFn: async () => {
      if (!canDispatch) throw new Error("Seu perfil não pode disparar a Júlia.");
      const cases = Array.from(selectedCases);
      if (cases.length === 0) throw new Error("Selecione ao menos um devedor.");
      if (cases.length > DISPATCH_BATCH_LIMIT) throw new Error(`Limite de ${DISPATCH_BATCH_LIMIT} devedores por lote.`);

      const errors: Array<{
        name: string;
        reason: string;
        correlationId?: string;
        errorType?: string;
      }> = [];
      for (const caseId of cases) {
        try {
          const { data, error } = await supabase.functions.invoke("ai-agent", {
            body: { case_id: caseId, message: "__SYSTEM_INITIATE__", channel: "whatsapp", tenant_id: tenantId, human_acknowledged: true },
          });
          const name = debtors?.find((d) => d.case_id === caseId)?.debtor_name || caseId;
          const parsed = parseAiAgentResponseBody(data);
          if (error) errors.push({ name, reason: "invoke_failed" });
          else if (parsed && isJuliaEnvelopeFailure(parsed)) {
            const d = parsed as Record<string, unknown>;
            errors.push({
              name,
              reason: typeof d.error === "string" ? d.error : "dispatch_failed",
              correlationId: typeof d.correlation_id === "string" ? d.correlation_id : undefined,
              errorType: typeof d.error_type === "string" ? d.error_type : undefined,
            });
          } else if (isJuliaDispatchDeliveryIncomplete(parsed)) {
            errors.push({ name, reason: "whatsapp_send_failed" });
          }
        } catch (e) {
          const name = debtors?.find((d) => d.case_id === caseId)?.debtor_name || caseId;
          errors.push({ name, reason: "exception" });
        }
      }
      return { total: cases.length, errors };
    },
    onSuccess: ({ total, errors }) => {
      const ok = total - errors.length;
      if (ok > 0) toast.success(`Cobrança iniciada para ${ok} devedor${ok > 1 ? "es" : ""}.`);
      if (errors.length > 0) {
        const grouped = errors.reduce<Record<string, number>>((acc, item) => {
          acc[item.reason] = (acc[item.reason] || 0) + 1;
          return acc;
        }, {});
        const summary = Object.entries(grouped)
          .map(([reason, count]) => `${count} ${humanizeDispatchError(reason)}`)
          .join(" • ");
        const supportIds = [...new Set(errors.map((e) => e.correlationId).filter(Boolean))] as string[];
        const idSuffix = supportIds.length
          ? ` — ID suporte: ${supportIds.join(", ")}`
          : "";
        const typeHint =
          errors.length === 1 && errors[0].reason === "internal_error_handled" && errors[0].errorType
            ? ` (${errors[0].errorType})`
            : "";
        toast.error(`Falha em ${errors.length} envio${errors.length > 1 ? "s" : ""}: ${summary}${typeHint}${idSuffix}`);
      }
      setSelectedCases(new Set());
      setSelectedPortfolioId(null);
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const handleClose = () => {
    if (dispatch.isPending) return;
    setSelectedPortfolioId(null);
    setSelectedCases(new Set());
    setSearch("");
    onOpenChange(false);
  };

  const phaseLabels: Record<number, string> = {
    1: "Abordagem", 2: "Confirmação", 3: "Apresentação", 4: "Negociação", 5: "Fechamento",
  };

  return (
    <TooltipProvider delayDuration={400}>
      <>
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5" /> Selecionar Devedores para Cobrança
            </DialogTitle>
            <DialogDescription>
              {!selectedPortfolioId ? "Escolha uma carteira para visualizar os devedores disponíveis." : "Selecione os devedores que receberão a cobrança via Júlia."}
            </DialogDescription>
          </DialogHeader>

          {!canDispatch && (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              Seu perfil não tem permissão para disparar a Júlia.
            </div>
          )}

          {!selectedPortfolioId && (
            <div className="space-y-2 overflow-y-auto flex-1">
              {loadingPortfolios && Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
              {!loadingPortfolios && errorPortfolios && <p className="text-sm text-destructive text-center py-8">Erro ao carregar carteiras. Tente novamente.</p>}
              {!loadingPortfolios && !errorPortfolios && portfolios?.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">Nenhuma carteira encontrada.</p>}
              {portfolios?.map((p) => (
                <button key={p.id} onClick={() => { if (!canDispatch) return; setSelectedPortfolioId(p.id); setSelectedCases(new Set()); setSearch(""); }}
                  disabled={!canDispatch}
                  className="w-full flex items-center justify-between rounded-lg border p-4 hover:bg-accent/50 transition-colors text-left disabled:opacity-60 disabled:cursor-not-allowed">
                  <div>
                    <p className="font-medium text-sm">{p.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5"><Users className="inline h-3 w-3 mr-1" />{p.case_count} casos • {formatCurrency(p.total_value)}</p>
                  </div>
                  <Badge variant="outline" className="text-xs">{p.case_count}</Badge>
                </button>
              ))}
            </div>
          )}

          {selectedPortfolioId && (
            <div className="flex flex-col flex-1 gap-3 overflow-hidden">
              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={() => { setSelectedPortfolioId(null); setSelectedCases(new Set()); }}>
                  <ArrowLeft className="h-4 w-4 mr-1" /> Voltar
                </Button>
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input placeholder="Buscar por nome ou CPF..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 h-9" />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={selectAll} disabled={!canDispatch || dispatch.isPending || selectableDebtors.length === 0}>Selecionar elegíveis</Button>
                <Button variant="outline" size="sm" onClick={clearSelection} disabled={dispatch.isPending || selectedCases.size === 0}>Limpar seleção</Button>
                <Badge variant="secondary">{selectableDebtors.length} elegível{selectableDebtors.length !== 1 ? "eis" : ""}</Badge>
                {blockedDebtors.length > 0 && (
                  <Badge variant="outline">{blockedDebtors.length} em atendimento recente</Badge>
                )}
                <Badge variant="secondary" className="ml-auto">{selectedCases.size} selecionado{selectedCases.size !== 1 ? "s" : ""}</Badge>
              </div>

              <div className="overflow-y-auto flex-1 border rounded-md divide-y">
                {loadingDebtors && Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
                {!loadingDebtors && errorDebtors && <p className="text-sm text-destructive text-center py-8">Erro ao carregar devedores. Tente novamente.</p>}
                {!loadingDebtors && !errorDebtors && filteredDebtors.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">Nenhum devedor encontrado.</p>}
                {filteredDebtors.map((d) => {
                  const rowDisabled = d.ai_busy_recent || !canDispatch || dispatch.isPending;
                  return (
                    <div key={d.case_id}
                      role="button"
                      tabIndex={rowDisabled ? -1 : 0}
                      onClick={() => !rowDisabled && toggleCase(d.case_id)}
                      onKeyDown={(e) => { if (!rowDisabled && (e.key === " " || e.key === "Enter")) { e.preventDefault(); toggleCase(d.case_id); } }}
                      className={`flex items-center gap-3 px-3 py-2.5 transition-colors select-none ${d.ai_busy_recent ? "bg-muted/40 cursor-not-allowed opacity-70" : rowDisabled ? "opacity-60 cursor-not-allowed" : "hover:bg-accent/30 cursor-pointer"}`}>
                      <Checkbox checked={selectedCases.has(d.case_id)} disabled={rowDisabled} tabIndex={-1} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{d.debtor_name}</p>
                        <p className="text-xs text-muted-foreground">{d.debtor_cpf}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <p className="text-sm font-medium cursor-help underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">
                              {formatCurrency(d.display_total)}
                            </p>
                          </TooltipTrigger>
                          <TooltipContent side="left" className="max-w-[240px]">
                            <p className="text-xs">
                              {d.debt_from_ledger
                                ? "Soma das dívidas ativas do devedor (tabela debts, excl. pagas/canceladas/prescritas)."
                                : "Valor pode estar desatualizado: exibindo saldo do caso (total atual ou total do caso) quando não há dívidas ativas somadas."}
                            </p>
                          </TooltipContent>
                        </Tooltip>
                        {d.ai_busy_recent ? (
                          <Badge variant="secondary" className="text-[10px]">Em atendimento</Badge>
                        ) : d.ai_status === "active" ? (
                          <Badge variant="outline" className="text-[10px]">Sessão ativa (ociosa)</Badge>
                        ) : d.ai_phase != null ? (
                          <Badge variant="outline" className="text-[10px]">{phaseLabels[d.ai_phase] || `Fase ${d.ai_phase}`}</Badge>
                        ) : (
                          <Badge variant="secondary" className="text-[10px]">Sem sessão</Badge>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <Button className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                disabled={!canDispatch || selectedCases.size === 0 || dispatch.isPending || selectedCases.size > DISPATCH_BATCH_LIMIT}
                onClick={() => setConfirmOpen(true)}>
                <Zap className="h-4 w-4 mr-2" />
                {dispatch.isPending ? "Disparando..." : `Disparar para ${selectedCases.size} devedor${selectedCases.size !== 1 ? "es" : ""} selecionado${selectedCases.size !== 1 ? "s" : ""}`}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" /> Confirmar Disparo
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>Você está prestes a iniciar cobrança via Júlia para <strong>{selectedCases.size} devedor{selectedCases.size !== 1 ? "es" : ""}</strong>.</p>
                {selectedDebtorNames.length <= 10 && (
                  <ul className="text-xs space-y-0.5 max-h-40 overflow-y-auto">
                    {selectedDebtorNames.map((n, i) => <li key={i}>• {n}</li>)}
                  </ul>
                )}
                {selectedCases.size > DISPATCH_BATCH_LIMIT && <p className="text-xs text-destructive">O lote excede o limite de {DISPATCH_BATCH_LIMIT} devedores.</p>}
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" /> Cada devedor receberá uma mensagem WhatsApp. Esta ação não pode ser desfeita.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={dispatch.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-primary hover:bg-primary/90"
              disabled={dispatch.isPending || selectedCases.size > DISPATCH_BATCH_LIMIT || !canDispatch}
              onClick={(e) => { e.preventDefault(); setConfirmOpen(false); dispatch.mutate(); }}>
              {dispatch.isPending ? "Disparando..." : "Confirmar Disparo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </>
    </TooltipProvider>
  );
}

function humanizeDispatchError(reason: string): string {
  switch (reason) {
    case "already_active_session": return "já em atendimento";
    case "unauthorized_role": case "unauthorized_tenant": case "Unauthorized": return "sem permissão";
    case "debtor_no_phone": return "sem telefone";
    case "whatsapp_send_failed": return "falha no WhatsApp";
    case "dispatch_batch_limit_exceeded": return "acima do limite";
    case "agent_inactive": return "agente desativado";
    case "case_not_found": return "caso não encontrado";
    case "cross_tenant_forbidden": return "caso de outro tenant";
    case "human_acknowledgment_required": return "confirmação necessária";
    case "internal_error_handled": return "erro interno do agente";
    case "invoke_failed": case "exception": case "dispatch_failed": return "falha na comunicação";
    case "missing_params": return "parâmetros faltando";
    default: return `falha operacional (${reason})`;
  }
}

/** Maior timestamp conhecido da sessão (prioriza updated_at quando existir no banco). */
function aiSessionLastActivityMs(session: {
  updated_at?: string | null;
  last_reactivation_at?: string | null;
  started_at?: string | null;
  created_at?: string | null;
}): number {
  let max = 0;
  for (const k of ["updated_at", "last_reactivation_at", "started_at", "created_at"] as const) {
    const v = session[k];
    if (!v) continue;
    const t = new Date(v).getTime();
    if (Number.isFinite(t) && t > max) max = t;
  }
  return max;
}

function maskCpf(cpf: string): string {
  if (!cpf || cpf.length < 11) return cpf;
  return `***${cpf.slice(3, 9)}**`;
}
