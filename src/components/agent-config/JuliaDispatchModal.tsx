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
import {
  humanizeJuliaBusinessFailure,
  humanizeJuliaDispatchError,
  isJuliaEnvelopeFailure,
  parseAiAgentResponseBody,
} from "@/lib/julia/aiAgentContract";
import { logOperatorAction } from "@/lib/operatorAudit";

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
  const { tenantId } = useAuth();
  const [selectedPortfolioId, setSelectedPortfolioId] = useState<string | null>(null);
  const [selectedCases, setSelectedCases] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [humanAck, setHumanAck] = useState(false);

  // Step 1: fetch portfolios with case counts
  const { data: portfolios, isLoading: loadingPortfolios } = useQuery({
    queryKey: ["dispatch-portfolios", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await (supabase as any)
        .from("client_portfolios")
        .select("id, name")
        .eq("tenant_id", tenantId)
        .eq("status", "ativa")
        .order("name");
      if (error) throw error;

      const results: Portfolio[] = [];
      for (const p of data || []) {
        const { count } = await (supabase as any)
          .from("collection_cases")
          .select("id", { count: "exact", head: true })
          .eq("portfolio_id", p.id)
          .eq("tenant_id", tenantId)
          .is("deleted_at", null);

        const { data: sumData } = await (supabase as any)
          .from("collection_cases")
          .select("total_debt")
          .eq("portfolio_id", p.id)
          .eq("tenant_id", tenantId)
          .is("deleted_at", null);

        const totalValue = (sumData || []).reduce((acc: number, r: any) => acc + (r.total_debt || 0), 0);
        results.push({ id: p.id, name: p.name, case_count: count || 0, total_value: totalValue });
      }
      return results;
    },
    enabled: open && !!tenantId,
  });

  // Step 2: fetch debtors for selected portfolio
  const { data: debtors, isLoading: loadingDebtors } = useQuery({
    queryKey: ["dispatch-debtors", tenantId, selectedPortfolioId],
    queryFn: async () => {
      if (!tenantId || !selectedPortfolioId) return [];
      const { data, error } = await (supabase as any)
        .from("collection_cases")
        .select("id, total_debt, stage, debtor_id, debtors(name, document_number)")
        .eq("portfolio_id", selectedPortfolioId)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;

      // Get active AI sessions for these cases
      const caseIds = (data || []).map((c: any) => c.id);
      let sessionsMap: Record<string, { phase: number; status: string }> = {};
      if (caseIds.length > 0) {
        const { data: sessions } = await (supabase as any)
          .from("ai_sessions")
          .select("case_id, current_phase, status")
          .in("case_id", caseIds)
          .eq("status", "active");
        for (const s of sessions || []) {
          sessionsMap[s.case_id] = { phase: s.current_phase, status: s.status };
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

  const toggleCase = (caseId: string) => {
    setSelectedCases((prev) => {
      const next = new Set(prev);
      if (next.has(caseId)) next.delete(caseId);
      else next.add(caseId);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedCases(new Set(filteredDebtors.map((d) => d.case_id)));
  };

  const clearSelection = () => setSelectedCases(new Set());

  const selectedDebtorNames = useMemo(
    () => (debtors || []).filter((d) => selectedCases.has(d.case_id)).map((d) => d.debtor_name),
    [debtors, selectedCases]
  );

  // Dispatch mutation
  const dispatch = useMutation({
    mutationFn: async () => {
      const cases = Array.from(selectedCases);
      const errors: string[] = [];

      for (const caseId of cases) {
        try {
          const { data, error } = await supabase.functions.invoke("ai-agent", {
            body: {
              case_id: caseId,
              message: "__SYSTEM_INITIATE__",
              channel: "whatsapp",
              tenant_id: tenantId,
              human_acknowledged: true,
            },
          });
          const name = debtors?.find((d) => d.case_id === caseId)?.debtor_name || caseId;
          if (error) {
            const msg = error.message ?? "";
            const reason = /failed to fetch|networkerror|load failed/i.test(msg)
              ? "network_error"
              : /401|403|unauthorized/i.test(msg)
                ? "unauthorized"
                : "invoke_failed";
            errors.push(`${name}: ${humanizeJuliaDispatchError(reason)}`);
            continue;
          }
          const parsed = parseAiAgentResponseBody(data);
          if (isJuliaEnvelopeFailure(parsed)) {
            errors.push(`${name}: ${humanizeJuliaBusinessFailure(parsed)}`);
          }
        } catch {
          const name = debtors?.find((d) => d.case_id === caseId)?.debtor_name || caseId;
          errors.push(`${name}: ${humanizeJuliaDispatchError("exception")}`);
        }
      }

      return { total: cases.length, errors };
    },
    onSuccess: ({ total, errors }) => {
      const ok = total - errors.length;
      if (ok > 0) {
        toast.success(`Cobrança iniciada para ${ok} devedor${ok > 1 ? "es" : ""}`);
        if (tenantId) {
          logOperatorAction({ action: "dispatch_ai", tenantId, portfolioId: selectedPortfolioId || undefined, description: `Disparo IA para ${ok} devedores`, metadata: { total, errors: errors.length } });
        }
      }
      for (const line of errors) toast.error(line);
      setSelectedCases(new Set());
      setSelectedPortfolioId(null);
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(humanizeJuliaDispatchError(e?.message)),
  });

  const handleClose = () => {
    if (dispatch.isPending) return;
    setSelectedPortfolioId(null);
    setSelectedCases(new Set());
    setSearch("");
    setHumanAck(false);
    setConfirmOpen(false);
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

          {/* Step 1: Portfolio list */}
          {!selectedPortfolioId && (
            <div className="space-y-2 overflow-y-auto flex-1">
              {loadingPortfolios && Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
              {portfolios?.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">Nenhuma carteira encontrada.</p>}
              {portfolios?.map((p) => (
                <button
                  key={p.id}
                  onClick={() => { setSelectedPortfolioId(p.id); setSelectedCases(new Set()); setSearch(""); }}
                  className="w-full flex items-center justify-between rounded-lg border p-4 hover:bg-accent/50 transition-colors text-left"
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
                <Button variant="outline" size="sm" onClick={selectAll}>Selecionar todos</Button>
                <Button variant="outline" size="sm" onClick={clearSelection}>Limpar seleção</Button>
                <Badge variant="secondary" className="ml-auto">{selectedCases.size} selecionado{selectedCases.size !== 1 ? "s" : ""}</Badge>
              </div>

              <div className="overflow-y-auto flex-1 border rounded-md divide-y">
                {loadingDebtors && Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
                {!loadingDebtors && filteredDebtors.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-8">Nenhum devedor encontrado.</p>
                )}
                {filteredDebtors.map((d) => (
                  <label
                    key={d.case_id}
                    className="flex items-center gap-3 px-3 py-2.5 hover:bg-accent/30 cursor-pointer transition-colors"
                  >
                    <Checkbox
                      checked={selectedCases.has(d.case_id)}
                      onCheckedChange={() => toggleCase(d.case_id)}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{d.debtor_name}</p>
                      <p className="text-xs text-muted-foreground">{d.debtor_cpf}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-medium">{formatCurrency(d.total_debt)}</p>
                      {d.ai_phase != null ? (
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
                disabled={selectedCases.size === 0 || dispatch.isPending}
                onClick={() => setConfirmOpen(true)}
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
      <AlertDialog
        open={confirmOpen}
        onOpenChange={(v) => {
          setConfirmOpen(v);
          if (!v) setHumanAck(false);
        }}
      >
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
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  Cada devedor receberá uma mensagem WhatsApp. Esta ação não pode ser desfeita.
                </p>
                <label className="flex items-start gap-2 text-sm text-foreground cursor-pointer select-none">
                  <Checkbox
                    checked={humanAck}
                    onCheckedChange={(c) => setHumanAck(c === true)}
                    className="mt-0.5"
                  />
                  <span>
                    Confirmo que revisei a lista e autorizo o envio das mensagens de cobrança (validação humana antes da execução).
                  </span>
                </label>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={dispatch.isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-primary hover:bg-primary/90"
              disabled={dispatch.isPending || !humanAck}
              onClick={(e) => {
                e.preventDefault();
                if (!humanAck) return;
                setConfirmOpen(false);
                setHumanAck(false);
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

function maskCpf(cpf: string): string {
  if (!cpf || cpf.length < 11) return cpf;
  return `***${cpf.slice(3, 9)}**`;
}
