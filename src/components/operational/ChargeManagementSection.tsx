import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import {
  useCaseChargeSummary,
  useCaseChargesList,
  useEmitCaseCharge,
  chargeNextAction,
  chargeTypeLabel,
  chargeStatusLabel,
  type CaseChargeFilters,
} from "@/hooks/useCaseCharges";
import { formatCurrency, STAGE_LABELS } from "@/hooks/useDashboardMetrics";
import { NewCaseChargeModal } from "@/components/operational/NewCaseChargeModal";

const emptyFilters = (): CaseChargeFilters => ({
  debtorId: "",
  caseId: "",
  status: "",
  dueFrom: "",
  dueTo: "",
  orderMode: "due_asc",
  page: 0,
  pageSize: 50,
});

export function ChargeManagementSection() {
  const { profile } = useAuth();
  const tenantId = profile?.tenant_id;
  const navigate = useNavigate();
  const [filters, setFilters] = useState<CaseChargeFilters>(emptyFilters);
  const [modalOpen, setModalOpen] = useState(false);

  const { data: summary, isLoading: loadingSummary, error: errSummary, refetch: refetchSum } =
    useCaseChargeSummary();
  const {
    data: listResult,
    isLoading: loadingRows,
    error: errRows,
    refetch: refetchList,
  } = useCaseChargesList(filters);
  const emitCharge = useEmitCaseCharge();
  const rows = listResult?.rows ?? [];
  const totalRows = listResult?.total ?? 0;
  const pageSize = filters.pageSize;
  const pageIndex = filters.page;
  const pageCount = Math.max(1, Math.ceil(totalRows / pageSize));
  const fromIdx = totalRows === 0 ? 0 : pageIndex * pageSize + 1;
  const toIdx = totalRows === 0 ? 0 : Math.min(totalRows, (pageIndex + 1) * pageSize);

  const { data: debtorOptions = [] } = useQuery({
    queryKey: ["case-charges-debtors", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("debtors")
        .select("id, name, document_number")
        .eq("tenant_id", tenantId!)
        .is("deleted_at", null)
        .order("name")
        .limit(400);
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: caseOptions = [] } = useQuery({
    queryKey: ["case-charges-cases-filter", tenantId, filters.debtorId],
    enabled: !!tenantId && !!filters.debtorId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("collection_cases")
        .select("id, stage")
        .eq("tenant_id", tenantId!)
        .eq("debtor_id", filters.debtorId)
        .is("deleted_at", null);
      if (error) throw error;
      return data ?? [];
    },
  });

  const historyActive = useMemo(
    () => !!(filters.debtorId || filters.caseId),
    [filters.debtorId, filters.caseId],
  );

  useEffect(() => {
    if (loadingRows || errRows) return;
    if (totalRows > 0 && rows.length === 0 && pageIndex > 0) {
      setFilters((f) => ({ ...f, page: 0 }));
    }
  }, [loadingRows, errRows, totalRows, rows.length, pageIndex]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Gestão de Cobranças</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Planejamento por caso; rascunhos podem ser emitidos no Asaas (PIX) pela ação &quot;Emitir&quot;.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => { refetchSum(); refetchList(); }}>
            <RefreshCw className="h-4 w-4 mr-1" />
            Atualizar
          </Button>
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <Plus className="h-4 w-4 mr-1" />
            Nova cobrança
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {loadingSummary ? (
          <>
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-24 rounded-lg" />
            ))}
          </>
        ) : errSummary ? (
          <Card className="col-span-full border-destructive/30">
            <CardContent className="pt-4 text-sm text-destructive">Erro ao carregar resumo.</CardContent>
          </Card>
        ) : summary ? (
          <>
            <Card>
              <CardContent className="pt-4">
                <p className="section-label mb-1">Vencem hoje</p>
                <p className="text-2xl font-semibold tabular-nums">{summary.dueToday}</p>
                <p className="text-2xs text-muted-foreground mt-2 leading-snug">
                  Calendário São Paulo · <code className="text-2xs">due_date</code> = hoje
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="section-label mb-1">Vencem em 7 dias</p>
                <p className="text-2xl font-semibold tabular-nums">{summary.dueNext7Days}</p>
                <p className="text-2xs text-muted-foreground mt-2 leading-snug">
                  Entre amanhã e +7 dias (SP) · só rascunho/gerada/pendente
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="section-label mb-1">Em atraso (calendário)</p>
                <p className="text-2xl font-semibold tabular-nums text-destructive">{summary.overdue}</p>
                <p className="text-2xs text-muted-foreground mt-2 leading-snug">
                  <code className="text-2xs">due_date</code> &lt; hoje (SP) · fila operacional · não depende do status “Vencida (status)” no banco
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4">
                <p className="section-label mb-1">Pagas hoje</p>
                <p className="text-2xl font-semibold tabular-nums text-emerald-700">{summary.paidToday}</p>
                <p className="text-2xs text-muted-foreground mt-2 leading-snug">
                  <code className="text-2xs">paid_at</code> na faixa BRT do dia
                </p>
              </CardContent>
            </Card>
          </>
        ) : null}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Filtros</CardTitle>
          <CardDescription>
            Refine por devedor, caso, status ou vencimento. Novas cobranças entram como Rascunho; após &quot;Emitir&quot;,
            status Pendente com ID no provedor. “Em atraso” nos cards usa calendário (
            <code className="text-2xs">due_date</code>
            ), não só este filtro.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="space-y-2">
            <Label>Devedor</Label>
            <Select
              value={filters.debtorId || "__all__"}
              onValueChange={(v) =>
                setFilters((f) => ({
                  ...f,
                  debtorId: v === "__all__" ? "" : v,
                  caseId: "",
                  page: 0,
                }))
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Todos</SelectItem>
                {debtorOptions.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Caso</Label>
            <Select
              value={filters.caseId || "__all__"}
              onValueChange={(v) =>
                setFilters((f) => ({ ...f, caseId: v === "__all__" ? "" : v, page: 0 }))
              }
              disabled={!filters.debtorId}
            >
              <SelectTrigger>
                <SelectValue placeholder={filters.debtorId ? "Todos do devedor" : "Filtrar devedor primeiro"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Todos</SelectItem>
                {caseOptions.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.id.slice(0, 8)}…
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Status</Label>
            <Select
              value={filters.status || "__all__"}
              onValueChange={(v) =>
                setFilters((f) => ({ ...f, status: v === "__all__" ? "" : v, page: 0 }))
              }
            >
              <SelectTrigger>
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Todos</SelectItem>
                <SelectItem value="draft">Rascunho</SelectItem>
                <SelectItem value="generated">Gerada</SelectItem>
                <SelectItem value="pending">Pendente</SelectItem>
                <SelectItem value="paid">Paga</SelectItem>
                <SelectItem value="overdue">{chargeStatusLabel("overdue")}</SelectItem>
                <SelectItem value="cancelled">Cancelada</SelectItem>
                <SelectItem value="refunded">Estornada</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Venc. de</Label>
            <Input
              type="date"
              value={filters.dueFrom}
              onChange={(e) => setFilters((f) => ({ ...f, dueFrom: e.target.value, page: 0 }))}
            />
          </div>
          <div className="space-y-2">
            <Label>Venc. até</Label>
            <Input
              type="date"
              value={filters.dueTo}
              onChange={(e) => setFilters((f) => ({ ...f, dueTo: e.target.value, page: 0 }))}
            />
          </div>
          <div className="space-y-2">
            <Label>Ordenação</Label>
            <Select
              value={filters.orderMode}
              onValueChange={(v) =>
                setFilters((f) => ({
                  ...f,
                  orderMode: v as CaseChargeFilters["orderMode"],
                  page: 0,
                }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="due_asc">Vencimento (crescente)</SelectItem>
                <SelectItem value="created_desc">Criação (mais recente)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex items-end">
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setFilters(emptyFilters())}>
              Limpar filtros
            </Button>
          </div>
        </CardContent>
      </Card>

      {historyActive ? (
        <div className="rounded-lg border border-dashed bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          Modo histórico: exibindo cobranças do devedor/caso selecionado. Ajuste ordenação para “Criação” para ver as últimas entradas primeiro.
        </div>
      ) : null}

      <Card className="overflow-hidden">
        <CardHeader className="pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <CardTitle className="text-base">Cobranças registradas</CardTitle>
          {totalRows > 0 ? (
            <p className="text-2xs text-muted-foreground tabular-nums">
              {fromIdx}–{toIdx} de {totalRows} · página {pageIndex + 1}/{pageCount} · {pageSize} por página
            </p>
          ) : null}
        </CardHeader>
        <CardContent className="p-0 mt-4">
          {loadingRows ? (
            <div className="p-6">
              <Skeleton className="h-48 w-full" />
            </div>
          ) : errRows ? (
            <div className="p-6 text-sm text-destructive">Erro ao carregar lista.</div>
          ) : rows.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Nenhuma cobrança local. Use “Nova cobrança” para começar.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Devedor</th>
                    <th>Caso</th>
                    <th>Tipo</th>
                    <th>Parcela</th>
                    <th className="text-right">Valor</th>
                    <th>Vencimento</th>
                    <th>Status</th>
                    <th>Próxima ação</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const d = r.debtors;
                    const st = r.collection_cases?.stage;
                    const parcel =
                      r.charge_type === "installment" && r.installment_number != null
                        ? `${r.installment_number}${r.installment_group_id ? " (grupo)" : ""}`
                        : "—";
                    return (
                      <tr key={r.id}>
                        <td>
                          <p className="font-medium text-sm">{d?.name ?? "—"}</p>
                          <p className="text-2xs text-muted-foreground font-mono">{d?.document_number}</p>
                        </td>
                        <td className="text-2xs font-mono">
                          <button
                            type="button"
                            className="text-primary hover:underline"
                            onClick={() => navigate(`/cases/${r.case_id}`)}
                          >
                            {r.case_id.slice(0, 8)}…
                          </button>
                          {st ? (
                            <span className="block text-muted-foreground mt-0.5">
                              {STAGE_LABELS[st as keyof typeof STAGE_LABELS] ?? st}
                            </span>
                          ) : null}
                        </td>
                        <td>{chargeTypeLabel(r.charge_type)}</td>
                        <td className="tabular-nums text-sm">{parcel}</td>
                        <td className="text-right font-mono tabular-nums">{formatCurrency(Number(r.amount))}</td>
                        <td className="text-sm tabular-nums">{r.due_date}</td>
                        <td>
                          <span className="status-badge status-neutral text-2xs">
                            {chargeStatusLabel(r.status)}
                          </span>
                        </td>
                        <td className="text-sm text-muted-foreground max-w-[200px]">
                          {chargeNextAction(r.status, r.due_date)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="flex flex-col items-end gap-1">
                            {r.status === "draft" ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                className="h-7 text-2xs"
                                disabled={emitCharge.isPending && emitCharge.variables === r.id}
                                onClick={() =>
                                  emitCharge.mutate(r.id, {
                                    onSuccess: (payload) => {
                                      toast.success(
                                        payload?.idempotent
                                          ? "Cobrança já estava emitida."
                                          : "Cobrança emitida. Status: pendente no provedor.",
                                      );
                                    },
                                    onError: (err: unknown) => {
                                      const msg =
                                        err instanceof Error
                                          ? err.message
                                          : "Não foi possível emitir a cobrança.";
                                      toast.error(msg);
                                    },
                                  })
                                }
                              >
                                {emitCharge.isPending && emitCharge.variables === r.id
                                  ? "Emitindo…"
                                  : "Emitir"}
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 text-2xs"
                              onClick={() => navigate(`/cases/${r.case_id}`)}
                            >
                              Caso
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {totalRows > pageSize ? (
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-t bg-muted/20">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={pageIndex <= 0}
                onClick={() => setFilters((f) => ({ ...f, page: Math.max(0, f.page - 1) }))}
              >
                Anterior
              </Button>
              <span className="text-2xs text-muted-foreground tabular-nums">
                Página {pageIndex + 1} de {pageCount}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={(pageIndex + 1) * pageSize >= totalRows}
                onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
              >
                Próxima
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <NewCaseChargeModal open={modalOpen} onOpenChange={setModalOpen} />
    </div>
  );
}
