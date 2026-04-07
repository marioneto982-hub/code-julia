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

const DISPATCH_BATCH_LIMIT = 50;
const BLOCKED_PORTFOLIO_STATUSES = new Set(["arquivada", "inativa", "suspensa", "cancelada"]);
// Reliability Pack v1: operator re-added per latest spec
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
  total_debt: number;
  ai_phase: number | null;
  ai_status: string | null;
}

export function JuliaDispatchModal({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { tenantId, role } = useAuth();
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string | null>(null);
  const [selectedCases, setSelectedCases] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Step 1: fetch portfolios with case counts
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
      if (error) {
        console.error("[JuliaDispatch] Erro ao buscar carteiras:", { tenantId, error });
        throw error;
      }

      const eligiblePortfolios = (data || []).filter((p: any) => !BLOCKED_PORTFOLIO_STATUSES.has((p.status || "").toLowerCase()));

      if (!eligiblePortfolios.length) {
        console.info("[JuliaDispatch] Nenhuma carteira elegível encontrada", {
          tenantId,
          total: data?.length || 0,
          blockedStatuses: Array.from(BLOCKED_PORTFOLIO_STATUSES),
        });
        return [];
      }

      const portfolioIds = eligiblePortfolios.map((p: any) => p.id);

      // Batch: count cases per portfolio
      const { data: casesData, error: casesError } = await (supabase as any)
        .from("collection_cases")
        .select("portfolio_id, total_debt")
        .in("portfolio_id", portfolioIds)
        .eq("tenant_id", tenantId);

      if (casesError) {
        console.error("[JuliaDispatch] Erro ao buscar casos:", casesError);
      }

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

  // Step 2: fetch debtors for selected portfolio
  const { data: debtors, isLoading: loadingDebtors, error: errorDebtors } = useQuery({
    queryKey: ["dispatch-debtors", tenantId, selectedPortfolioId],
    queryFn: async () => {
      if (!tenantId || !selectedPortfolioId) return [];
      const { data, error } = await (supabase as any)
        .from("collection_cases")
        .select("id, total_debt, stage, debtor_id, debtors(name, document_number)")
        .eq("portfolio_id", selectedPortfolioId)
        .eq("tenant_id", tenantId)
        .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) {
        console.error("[JuliaDispatch] Erro ao buscar devedores:", { tenantId, selectedPortfolioId, error });
        throw error;
      }

      // Get active AI sessions for these cases
      const caseIds = (data || []).map((c: any) => c.id);
      let sessionsMap: Record<string, { phase: number; status: string }> = {};
      if (caseIds.length > 0) {
        const { data: sessions } = await (supabase as any)
          .from("ai_sessions")
          .select("case_id, negotiation_phase, current_phase, status")
          .in("case_id", caseIds)
          .eq("status", "active");
        for (const s of sessions || []) {
          sessionsMap[s.case_id] = { phase: s.negotiation_phase ?? s.current_phase, status: s.status };
        }
      }

      return (data || []).map((c: any) => ({
        case_id: c.id,
        debtor_name: c.debtors?.name || "Sem nome",
        debtor_cpf: maskCpf(c.debtors?.document_number || ""),
        total_debt: c.total_debt || 0,
        ai_phase: sessionsMap[c.id]?.phase ?? null,
        ai_status: sessionsMap[c.id]?.status ?? null,
      })) as DebtorRow[];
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
  const selectableDebtors = useMemo(
    () => filteredDebtors.filter((d) => d.ai_status !== "active"),
    [filteredDebtors]
  );
  const blockedDebtors = useMemo(
    () => filteredDebtors.filter((d) => d.ai_status === "active"),
    [filteredDebtors]
  );

  const toggleCase = (caseId: string) => {
    const debtor = filteredDebtors.find((item) => item.case_id === caseId);
    if (!debtor || debtor.ai_status === "active" || !canDispatch) return;
    setSelectedCases((prev) => {
      const next = new Set(prev);
      if (next.has(caseId)) next.delete(caseId);
      else if (prev.size >= DISPATCH_BATCH_LIMIT) {
        toast.warning(`Limite de ${DISPATCH_BATCH_LIMIT} devedores por lote atingido.`);
        return prev;
      } else next.add(caseId);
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

  // BUG-FE-02: Pre-dispatch re-check for sessions that became active after data load
  const [activeSessionWarning, setActiveSessionWarning] = useState<string[] | null>(null);

  // Dispatch mutation
  const dispatch = useMutation({
    mutationFn: async () => {
      if (!canDispatch) {
        throw new Error("Seu perfil não pode disparar a Júlia.");
      }

      const cases = Array.from(selectedCases);
      if (cases.length === 0) {
        throw new Error("Selecione ao menos um devedor.");
      }
      if (cases.length > DISPATCH_BATCH_LIMIT) {
        throw new Error(`Limite de ${DISPATCH_BATCH_LIMIT} devedores por lote.`);
      }

      const errors: Array<{ name: string; reason: string }> = [];

      for (const caseId of cases) {
        try {
          const { data, error } = await supabase.functions.invoke("ai-agent", {
            body: { case_id: caseId, message: "__SYSTEM_INITIATE__", channel: "whatsapp", tenant_id: tenantId },
          });
          const name = debtors?.find((d) => d.case_id === caseId)?.debtor_name || caseId;
          if (error) {
            // BUG-FE-03: Differentiate network/auth/server errors
            const errMsg = typeof error === "object" ? (error as any)?.message || "" : String(error);
            const reason = errMsg.includes("Failed to fetch") || errMsg.includes("NetworkError")
              ? "network_error"
              : errMsg.includes("401") || errMsg.includes("403")
                ? "unauthorized_role"
                : "invoke_failed";
            console.error("[JuliaDispatch] Erro invoke:", { caseId, error, reason });
            errors.push({ name, reason });
          } else if (data && data.ok === false) {
            // active_session_exists: hard block — item skipped, batch continues for remaining
            if (data.error === "active_session_exists") {
              console.log("[JuliaDispatch] Skipped (active session):", { caseId, session_id: data.session_id });
              errors.push({ name, reason: "active_session_exists" });
            } else {
              console.error("[JuliaDispatch] Falha no envio:", { caseId, error: data.error, failure_class: data.failure_class });
              errors.push({ name, reason: data.error || "dispatch_failed" });
            }
          }
        } catch (e) {
          console.error("[JuliaDispatch] Exceção:", e);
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
        toast.error(`Falha em ${errors.length} envio${errors.length > 1 ? "s" : ""}: ${summary}`);
      }
      setSelectedCases(new Set());
      setSelectedPortfolioId(null);
      setActiveSessionWarning(null);
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message),
  });

  const handleClose = () => {
    if (dispatch.isPending) return;
    setSelectedPortfolioId(null);
    setSelectedCases(new Set());
    setSearch("");
    setActiveSessionWarning(null);
    onOpenChange(false);
  };

  const phaseLabels: Record<number, string> = {
    1: "Abordagem",
    2: "Confirmação",
    3: "Apresentação",
    4: "Negociação",
    5: "Fechamento",
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5" /> Selecionar Devedores para Cobrança
            </DialogTitle>
            <DialogDescription>
              {!selectedPortfolioId
                ? "Escolha uma carteira para visualizar os devedores disponíveis."
                : "Selecione os devedores que receberão a cobrança via Júlia."}
            </DialogDescription>
          </DialogHeader>

          {!canDispatch && (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              Seu perfil não tem permissão para disparar a Júlia.
            </div>
          )}

          {/* Step 1: Portfolio list */}
          {!selectedPortfolioId && (
            <div className="space-y-2 overflow-y-auto flex-1">
              {loadingPortfolios && Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
              {!loadingPortfolios && errorPortfolios && (
                <p className="text-sm text-destructive text-center py-8">Erro ao carregar carteiras. Tente novamente.</p>
              )}
              {!loadingPortfolios && !errorPortfolios && portfolios?.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-8">Nenhuma carteira encontrada.</p>
              )}
              {portfolios?.map((p) => (
                <button
                  key={p.id}
                  onClick={() => { if (!canDispatch) return; setSelectedPortfolioId(p.id); setSelectedCases(new Set()); setSearch(""); }}
                  disabled={!canDispatch}
                  className="w-full flex items-center justify-between rounded-lg border p-4 hover:bg-accent/50 transition-colors text-left disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <div>
                    <p className="font-medium text-sm">{p.name}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      <Users className="inline h-3 w-3 mr-1" />{p.case_count} casos • {formatCurrency(p.total_value)}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-xs">{p.case_count}</Badge>
                </button>
              ))}
            </div>
          )}

          {/* Step 2: Debtor list */}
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
                {blockedDebtors.length > 0 && <Badge variant="outline">{blockedDebtors.length} já em atendimento</Badge>}
                <Badge variant="secondary" className="ml-auto">{selectedCases.size} selecionado{selectedCases.size !== 1 ? "s" : ""}</Badge>
              </div>

              <div className="overflow-y-auto flex-1 border rounded-md divide-y">
                {loadingDebtors && Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
                {!loadingDebtors && errorDebtors && (
                  <p className="text-sm text-destructive text-center py-8">Erro ao carregar devedores. Tente novamente.</p>
                )}
                {!loadingDebtors && !errorDebtors && filteredDebtors.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-8">Nenhum devedor encontrado.</p>
                )}
                {filteredDebtors.map((d) => (
                  <label
                    key={d.case_id}
                    className={`flex items-center gap-3 px-3 py-2.5 transition-colors ${d.ai_status === "active" ? "bg-muted/40 cursor-not-allowed opacity-70" : "hover:bg-accent/30 cursor-pointer"}`}
                  >
                    <Checkbox
                      checked={selectedCases.has(d.case_id)}
                      disabled={d.ai_status === "active" || !canDispatch || dispatch.isPending}
                      onCheckedChange={() => toggleCase(d.case_id)}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{d.debtor_name}</p>
                      <p className="text-xs text-muted-foreground">{d.debtor_cpf}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-medium">{formatCurrency(d.total_debt)}</p>
                      {d.ai_status === "active" ? (
                        <Badge variant="secondary" className="text-[10px]">Em atendimento</Badge>
                      ) : d.ai_phase != null ? (
                        <Badge variant="outline" className="text-[10px]">{phaseLabels[d.ai_phase] || `Fase ${d.ai_phase}`}</Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">Sem sessão</Badge>
                      )}
                    </div>
                  </label>
                ))}
              </div>

              <Button
                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
                disabled={!canDispatch || selectedCases.size === 0 || dispatch.isPending || selectedCases.size > DISPATCH_BATCH_LIMIT}
                onClick={async () => {
                  // BUG-FE-02: Server-side re-check for active sessions before confirming
                  const caseIds = Array.from(selectedCases);
                  const { data: activeSessions } = await (supabase as any)
                    .from("ai_sessions")
                    .select("case_id")
                    .in("case_id", caseIds)
                    .eq("status", "active");
                  const activeIds = new Set((activeSessions || []).map((s: any) => s.case_id));
                  if (activeIds.size > 0) {
                    const names = (debtors || [])
                      .filter((d) => activeIds.has(d.case_id))
                      .map((d) => d.debtor_name);
                    setActiveSessionWarning(names);
                    // Sanitize selection: keep only dispatchable cases
                    const dispatchable = new Set(caseIds.filter((id) => !activeIds.has(id)));
                    setSelectedCases(dispatchable);
                    if (dispatchable.size === 0) {
                      toast.warning("Todos os casos selecionados já estão em atendimento pela Júlia.");
                      return;
                    }
                  } else {
                    setActiveSessionWarning(null);
                  }
                  setConfirmOpen(true);
                }}
              >
                <Zap className="h-4 w-4 mr-2" />
                {dispatch.isPending
                  ? "Disparando..."
                  : `Disparar para ${selectedCases.size} devedor${selectedCases.size !== 1 ? "es" : ""} selecionado${selectedCases.size !== 1 ? "s" : ""}`}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Confirmation dialog */}
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Confirmar Disparo
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Você está prestes a iniciar cobrança via Júlia para{" "}
                  <strong>{selectedCases.size} devedor{selectedCases.size !== 1 ? "es" : ""}</strong>.
                </p>
                {selectedDebtorNames.length <= 10 && (
                  <ul className="text-xs space-y-0.5 max-h-40 overflow-y-auto">
                    {selectedDebtorNames.map((n, i) => (
                      <li key={i} className="flex items-center gap-1">• {n}</li>
                    ))}
                  </ul>
                )}
                {activeSessionWarning && activeSessionWarning.length > 0 && (
                  <div className="rounded-md border border-yellow-500/30 bg-yellow-500/5 p-2">
                    <p className="text-xs font-medium text-yellow-700">{activeSessionWarning.length} caso(s) já estão em atendimento e foram removidos deste lote:</p>
                    <ul className="text-xs text-yellow-600 mt-1 space-y-0.5 max-h-20 overflow-y-auto">
                      {activeSessionWarning.map((n, i) => <li key={i}>• {n}</li>)}
                    </ul>
                  </div>
                )}
                {selectedCases.size > DISPATCH_BATCH_LIMIT && (
                  <p className="text-xs text-destructive">O lote excede o limite de {DISPATCH_BATCH_LIMIT} devedores.</p>
                )}
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  Cada devedor receberá uma mensagem WhatsApp. Esta ação não pode ser desfeita.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={dispatch.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-primary hover:bg-primary/90"
              disabled={dispatch.isPending || selectedCases.size > DISPATCH_BATCH_LIMIT || !canDispatch}
              onClick={(e) => {
                e.preventDefault();
                setConfirmOpen(false);
                dispatch.mutate();
              }}
            >
              {dispatch.isPending ? "Disparando..." : "Confirmar Disparo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function humanizeDispatchError(reason: string): string {
  switch (reason) {
    case "active_session_exists":
    case "already_active_session":
      return "já em atendimento";
    case "unauthorized_role":
    case "unauthorized":
    case "insufficient_permissions":
      return "sem permissão";
    case "cross_tenant_forbidden":
      return "tenant inválido";
    case "debtor_no_phone":
      return "sem telefone";
    case "whatsapp_send_failed":
      return "falha no WhatsApp";
    case "network_error":
      return "erro de rede";
    case "case_not_found":
      return "caso não encontrado";
    case "session_create_failed":
      return "falha ao criar sessão";
    case "dispatch_batch_limit_exceeded":
      return "acima do limite";
    case "missing_params":
      return "dados incompletos";
    case "idempotency_insert_failed":
      return "erro de processamento";
    case "invoke_failed":
      return "erro ao chamar serviço";
    case "dispatch_failed":
      return "falha no disparo";
    case "exception":
      return "erro inesperado";
    default:
      return "falha operacional";
  }
}

function maskCpf(cpf: string): string {
  if (!cpf || cpf.length < 11) return cpf;
  return `***${cpf.slice(3, 9)}**`;
}
