import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRealtimeSync } from "@/hooks/useRealtimeSync";
import { AlertCircle, ArrowLeft, FolderOpen, DollarSign, TrendingUp, Clock, Pencil, Trash2, UserPlus } from "lucide-react";
import { AddDebtorToPortfolioModal } from "@/components/portfolios/AddDebtorToPortfolioModal";
import { logOperatorAction } from "@/lib/operatorAudit";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from "@/components/ui/pagination";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  formatCnpjMaskedInput,
  cnpjStoredToMasked,
} from "@/lib/cnpj-format";
import { validatePortfolioDocumentFields } from "@/lib/portfolio-document-validation";
import { useCNPJLookup } from "@/hooks/useCNPJLookup";

type PortfolioMetrics = {
  valor_principal: number;
  valor_com_juros: number;
  media_atraso: number;
  total_devedores: number;
  total_dividas: number;
};

type PortfolioRow = {
  id: string;
  tenant_id: string;
  name: string;
  store_name: string | null;
  cnpj: string | null;
  juros_diario: number;
  carencia_dias: number;
  multa_percentual: number;
  status: string;
  created_at: string;
  city: string | null;
  state: string | null;
  address_street: string | null;
  address_number: string | null;
  address_district: string | null;
  address_postal_code: string | null;
};

type PortfolioDeletePreview = {
  ok?: boolean;
  error?: string;
  already_archived?: boolean;
  debts_to_remove?: number;
  cases_to_remove?: number;
  orphan_debtors?: number;
};

function formatExecuteDeleteFailure(row: Record<string, unknown>): string {
  const step = row.failed_step != null ? String(row.failed_step) : "";
  const sqlstate = row.sqlstate != null ? String(row.sqlstate) : "";
  const message = row.message != null ? String(row.message) : "";
  const detail = row.detail != null ? String(row.detail) : "";
  const hint = row.hint != null ? String(row.hint) : "";
  const parts: string[] = [];
  if (step) parts.push(`Etapa: ${step}`);
  if (sqlstate) parts.push(`SQLSTATE ${sqlstate}`);
  if (message) parts.push(message);
  if (detail) parts.push(detail);
  if (hint) parts.push(`Dica: ${hint}`);
  return parts.length > 0 ? parts.join("\n") : String(row.error ?? "Falha na exclusão");
}

type CaseRow = {
  id: string;
  total_debt: number | string | null;
  stage: string | null;
  created_at: string;
  debtors: {
    name: string | null;
    document_number: string | null;
    phone_primary: string | null;
  } | null;
};

const PAGE_SIZE = 10;

function formatDate(value: string) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "-" : d.toLocaleString("pt-BR");
}

function formatCurrency(value: number | string | null) {
  const n = Number(value ?? 0);
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number.isNaN(n) ? 0 : n);
}

function formatDocument(value: string | null) {
  if (!value) return "-";
  const d = value.replace(/\D/g, "");
  if (d.length !== 11) return value;
  return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

function getStatusVariant(stage: string | null): "default" | "secondary" | "destructive" | "outline" {
  if (!stage) return "outline";
  const s = stage.toLowerCase();
  if (["novo", "contato_inicial", "em_negociacao", "proposta_enviada"].includes(s)) return "secondary";
  if (["acordo", "pago", "encerrado"].includes(s)) return "default";
  if (["cancelado", "juridico", "perdido"].includes(s)) return "destructive";
  return "outline";
}

export default function PortfolioDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { role } = useAuth();
  const [page, setPage] = useState(1);
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editStore, setEditStore] = useState("");
  const [editCnpj, setEditCnpj] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editState, setEditState] = useState("");
  const [editStreet, setEditStreet] = useState("");
  const [editNumber, setEditNumber] = useState("");
  const [editDistrict, setEditDistrict] = useState("");
  const [editCep, setEditCep] = useState("");
  const [editJuros, setEditJuros] = useState("");
  const [editCarencia, setEditCarencia] = useState("");
  const [editMulta, setEditMulta] = useState("");
  const cnpjLookup = useCNPJLookup();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePreview, setDeletePreview] = useState<PortfolioDeletePreview | null>(null);
  const [deletePreviewLoading, setDeletePreviewLoading] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [addDebtorOpen, setAddDebtorOpen] = useState(false);
  const [removeCaseId, setRemoveCaseId] = useState<string | null>(null);

  const canAdminPortfolio = role === "tenant_admin" || role === "super_admin";
  const isArchived = (s: string | undefined) => s === "arquivada";

  async function handleEditCNPJLookup() {
    const data = await cnpjLookup.lookup(editCnpj);
    if (!data) return;
    setEditStore(data.razao_social || editStore);
    setEditStreet(data.logradouro);
    setEditNumber(data.numero);
    setEditDistrict(data.bairro);
    setEditCity(data.municipio);
    setEditState(data.uf);
    const cep = data.cep;
    setEditCep(cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : cep);
    toast({ title: "CNPJ encontrado", description: data.razao_social });
  }

  const portfolioQuery = useQuery({
    queryKey: ["portfolio-detail", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_portfolios" as any)
        .select(
          "id, tenant_id, name, store_name, cnpj, juros_diario, carencia_dias, multa_percentual, status, created_at, city, state, address_street, address_number, address_district, address_postal_code",
        )
        .eq("id", id as string)
        .single();
      if (error) throw error;
      return data as unknown as PortfolioRow;
    },
  });

  const casesQuery = useQuery({
    queryKey: ["portfolio-cases", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("collection_cases")
        .select(`id, total_debt, stage, created_at, debtors:debtor_id (name, document_number, phone_primary)`)
        .eq("portfolio_id", id as string)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CaseRow[];
    },
  });

  const metricsQuery = useQuery<PortfolioMetrics>({
    queryKey: ["portfolio-metrics", id],
    enabled: Boolean(id) && Boolean(portfolioQuery.data?.tenant_id),
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("get_portfolio_metrics", {
        p_tenant_id: portfolioQuery.data!.tenant_id,
        p_portfolio_id: id,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return {
        valor_principal: Number(row?.valor_principal ?? 0),
        valor_com_juros: Number(row?.valor_com_juros ?? 0),
        media_atraso: Number(row?.media_atraso ?? 0),
        total_devedores: Number(row?.total_devedores ?? 0),
        total_dividas: Number(row?.total_dividas ?? 0),
      };
    },
  });

  // ── Realtime: atualiza métricas e lista quando banco muda ──
  useRealtimeSync({
    channelName: `portfolio-sync-${id}`,
    tables: ["collection_cases", "debts"],
    filter: `portfolio_id=eq.${id}`,
    queryKeys: [
      ["portfolio-cases", id!],
      ["portfolio-metrics", id!],
      ["portfolio-detail", id!],
    ],
    enabled: Boolean(id),
  });

  const updatePortfolio = useMutation({
    mutationFn: async () => {
      if (!id || !editName.trim()) throw new Error("Nome obrigatório");
      if (portfolioQuery.data && isArchived(portfolioQuery.data.status)) {
        throw new Error("Carteira arquivada não pode ser editada.");
      }
      const docCheck = validatePortfolioDocumentFields({
        name: editName,
        store_name: editStore,
        cnpjMaskedOrDigits: editCnpj,
        address_street: editStreet,
        address_number: editNumber,
        address_district: editDistrict,
        city: editCity,
        state: editState,
        address_postal_code: editCep,
      });
      if (!docCheck.ok) throw new Error((docCheck as any).message);
      const cnpjDigits = docCheck.cnpjDigits;
      const juros = parseFloat(editJuros.replace(",", "."));
      if (!Number.isFinite(juros) || juros < 0) {
        throw new Error("Juros diário inválido.");
      }
      const carencia = parseInt(editCarencia, 10);
      if (!Number.isFinite(carencia) || carencia < 0) {
        throw new Error("Carência inválida.");
      }
      const multa = parseFloat(editMulta.replace(",", "."));
      if (!Number.isFinite(multa) || multa < 0) {
        throw new Error("Multa inválida.");
      }
      const cepDigits = editCep.replace(/\D/g, "");
      const { error } = await supabase
        .from("client_portfolios")
        .update({
          name: editName.trim(),
          store_name: editStore.trim() || null,
          cnpj: cnpjDigits,
          city: editCity.trim() || null,
          state: editState.trim().toUpperCase().slice(0, 2) || null,
          address_street: editStreet.trim() || null,
          address_number: editNumber.trim() || null,
          address_district: editDistrict.trim() || null,
          address_postal_code: cepDigits.length === 8 ? cepDigits : editCep.trim() || null,
          juros_diario: juros,
          carencia_dias: carencia,
          multa_percentual: multa,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Carteira atualizada" });
      setEditOpen(false);
      queryClient.invalidateQueries({ queryKey: ["portfolio-detail", id] });
      queryClient.invalidateQueries({ queryKey: ["client_portfolios"] });
    },
    onError: (e: Error) => {
      toast({ title: "Erro ao salvar", description: e.message, variant: "destructive" });
    },
  });

  const deletePortfolio = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error("missing id");
      const archiveTimeoutMs = 20 * 60 * 1000;
      const archiveAbort = new AbortController();
      const archiveTimer = window.setTimeout(() => archiveAbort.abort(), archiveTimeoutMs);
      try {
        const { data, error } = await (supabase as any)
          .rpc("execute_delete_client_portfolio", { p_portfolio_id: id })
          .abortSignal(archiveAbort.signal);
        if (error) throw error;
        const row = data as Record<string, unknown> | null;
        if (!row?.ok) {
          const code = String(row?.error ?? "Falha na exclusão");
          if (code === "admin_only") {
            throw new Error("Apenas administradores do escritório podem arquivar carteiras.");
          }
          if (code === "execute_delete_client_portfolio_failed") {
            throw new Error(formatExecuteDeleteFailure(row));
          }
          throw new Error(code);
        }
        return row;
      } finally {
        window.clearTimeout(archiveTimer);
      }
    },
    onSuccess: () => {
      toast({ title: "Carteira arquivada", description: "Dados desta carteira foram removidos com segurança." });
      setDeleteOpen(false);
      queryClient.invalidateQueries({ queryKey: ["client_portfolios"] });
      queryClient.invalidateQueries({ queryKey: ["portfolio-detail", id] });
      navigate("/portfolios");
    },
    onError: (e: Error) => {
      toast({ title: "Não foi possível arquivar", description: e.message, variant: "destructive" });
    },
  });

  const removeCase = useMutation({
    mutationFn: async (caseId: string) => {
      const { error } = await supabase
        .from("collection_cases")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", caseId);
      if (error) throw error;
    },
    onSuccess: (_: void, caseId: string) => {
      toast({ title: "Devedor removido da carteira" });
      if (portfolioQuery.data?.tenant_id) {
        logOperatorAction({ action: "remove_debtor", tenantId: portfolioQuery.data.tenant_id, caseId, portfolioId: id, description: `Devedor removido da carteira` });
      }
      setRemoveCaseId(null);
      queryClient.invalidateQueries({ queryKey: ["portfolio-cases", id] });
      queryClient.invalidateQueries({ queryKey: ["portfolio-metrics", id] });
    },
    onError: (e: Error) => {
      toast({ title: "Erro ao remover", description: e.message, variant: "destructive" });
    },
  });

  async function openDeleteDialog() {
    if (!id) return;
    setDeleteConfirmed(false);
    setDeletePreview(null);
    setDeleteOpen(true);
    setDeletePreviewLoading(true);
    try {
      const { data, error } = await (supabase as any).rpc("preview_delete_client_portfolio", {
        p_portfolio_id: id,
      });
      if (error) throw error;
      setDeletePreview(data as PortfolioDeletePreview);
      if (data && (data as PortfolioDeletePreview).error === "forbidden") {
        toast({ title: "Sem permissão para visualizar o impacto", variant: "destructive" });
      }
    } catch (e) {
      toast({ title: "Erro ao calcular impacto", description: String(e), variant: "destructive" });
      setDeletePreview({ ok: false, error: "preview_failed" });
    } finally {
      setDeletePreviewLoading(false);
    }
  }

  function onEditOpenChange(open: boolean) {
    setEditOpen(open);
    if (open && portfolioQuery.data) {
      const d = portfolioQuery.data;
      setEditName(d.name);
      setEditStore(d.store_name ?? "");
      setEditCnpj(cnpjStoredToMasked(d.cnpj ?? ""));
      setEditCity(d.city ?? "");
      setEditState((d.state ?? "").toUpperCase().slice(0, 2));
      setEditStreet(d.address_street ?? "");
      setEditNumber(d.address_number ?? "");
      setEditDistrict(d.address_district ?? "");
      const cep = d.address_postal_code?.replace(/\D/g, "") ?? "";
      setEditCep(cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : (d.address_postal_code ?? ""));
      setEditJuros(String(d.juros_diario ?? 0.1));
      setEditCarencia(String(d.carencia_dias ?? 2));
      setEditMulta(String(d.multa_percentual ?? 0));
    }
  }

  const cases = casesQuery.data ?? [];
  const removeCaseName = useMemo(
    () => cases.find((c) => c.id === removeCaseId)?.debtors?.name || "este devedor",
    [cases, removeCaseId],
  );
  const totalPages = Math.max(1, Math.ceil(cases.length / PAGE_SIZE));
  const paginatedCases = useMemo(() => cases.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [cases, page]);
  const visiblePages = useMemo(() => {
    const start = Math.max(1, Math.min(page - 2, totalPages - 4));
    const end = Math.min(totalPages, start + 4);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }, [page, totalPages]);

  if (!id) {
    return (
      <AppLayout>
        <div className="p-6">
          <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-destructive">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="font-medium">ID da carteira nao informado.</p>
          </div>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6 p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Detalhes da carteira</h1>
            <p className="text-muted-foreground">Cases vinculados e informacoes da carteira.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {portfolioQuery.data && !isArchived(portfolioQuery.data.status) && (
              <Button
                variant="default"
                className="gap-2"
                onClick={() => setAddDebtorOpen(true)}
              >
                <UserPlus className="h-4 w-4" />
                Adicionar devedor
              </Button>
            )}
            {portfolioQuery.data && !isArchived(portfolioQuery.data.status) && (
              <Dialog open={editOpen} onOpenChange={onEditOpenChange}>
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={() => onEditOpenChange(true)}
                >
                  <Pencil className="h-4 w-4" />
                  Editar carteira
                </Button>
                <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Editar carteira</DialogTitle>
                  </DialogHeader>
                  <div className="space-y-3 py-2">
                    <p className="text-xs text-muted-foreground">
                      Dados do credor devem estar completos para gerar o termo automaticamente (CNPJ válido e endereço completo).
                    </p>
                    <div className="space-y-1">
                      <Label htmlFor="pf-name">Nome da carteira (operacional)</Label>
                      <Input
                        id="pf-name"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Ex.: Carteira Loja Centro Q1"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pf-cnpj">CNPJ</Label>
                      <div className="flex gap-2">
                        <Input
                          id="pf-cnpj"
                          inputMode="numeric"
                          autoComplete="off"
                          value={editCnpj}
                          onChange={(e) => setEditCnpj(formatCnpjMaskedInput(e.target.value))}
                          placeholder="00.000.000/0001-00"
                          className="flex-1"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={cnpjLookup.loading || editCnpj.replace(/\D/g, "").length !== 14}
                          onClick={handleEditCNPJLookup}
                          className="shrink-0"
                        >
                          {cnpjLookup.loading ? "Buscando..." : "Buscar"}
                        </Button>
                      </div>
                      {cnpjLookup.error && (
                        <p className="text-xs text-destructive">{cnpjLookup.error}</p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pf-store">Razão Social (credor no contrato)</Label>
                      <Input
                        id="pf-store"
                        value={editStore}
                        onChange={(e) => setEditStore(e.target.value)}
                        placeholder="Preenchido automaticamente pelo CNPJ"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pf-street">Logradouro</Label>
                      <Input
                        id="pf-street"
                        value={editStreet}
                        onChange={(e) => setEditStreet(e.target.value)}
                        placeholder="Rua, avenida..."
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="pf-num">Número</Label>
                        <Input
                          id="pf-num"
                          value={editNumber}
                          onChange={(e) => setEditNumber(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pf-dist">Bairro</Label>
                        <Input
                          id="pf-dist"
                          value={editDistrict}
                          onChange={(e) => setEditDistrict(e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="pf-city">Cidade</Label>
                        <Input
                          id="pf-city"
                          value={editCity}
                          onChange={(e) => setEditCity(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pf-uf">UF</Label>
                        <Input
                          id="pf-uf"
                          value={editState}
                          onChange={(e) => setEditState(e.target.value.toUpperCase().slice(0, 2))}
                          placeholder="SP"
                          maxLength={2}
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="pf-cep">CEP</Label>
                      <Input
                        id="pf-cep"
                        inputMode="numeric"
                        value={editCep}
                        onChange={(e) => {
                          const d = e.target.value.replace(/\D/g, "").slice(0, 8);
                          setEditCep(d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`);
                        }}
                        placeholder="00000-000"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="pf-juros">Juros diário (%)</Label>
                        <Input
                          id="pf-juros"
                          type="number"
                          min={0}
                          step="0.01"
                          value={editJuros}
                          onChange={(e) => setEditJuros(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pf-carencia">Carência (dias)</Label>
                        <Input
                          id="pf-carencia"
                          type="number"
                          min={0}
                          step={1}
                          value={editCarencia}
                          onChange={(e) => setEditCarencia(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="pf-multa">Multa (%)</Label>
                        <Input
                          id="pf-multa"
                          type="number"
                          min={0}
                          step={0.01}
                          value={editMulta}
                          onChange={(e) => setEditMulta(e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                  <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      disabled={!editName.trim() || updatePortfolio.isPending}
                      onClick={() => updatePortfolio.mutate()}
                    >
                      {updatePortfolio.isPending ? "Salvando..." : "Salvar"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
            {canAdminPortfolio && portfolioQuery.data && !isArchived(portfolioQuery.data.status) && (
              <Button variant="destructive" className="gap-2" onClick={() => void openDeleteDialog()}>
                <Trash2 className="h-4 w-4" />
                Arquivar carteira
              </Button>
            )}
            <Button variant="outline" onClick={() => navigate("/portfolios")}>
              <ArrowLeft className="mr-2 h-4 w-4" />Voltar
            </Button>
          </div>
        </div>

        {portfolioQuery.data?.status === "arquivada" && (
          <div className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-amber-950 dark:text-amber-100">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-medium">Esta carteira está arquivada.</p>
              <p className="text-sm opacity-90">
                Os registros operacionais foram removidos ou encerrados; ela não aparece nas listagens principais nem pode receber importações.
              </p>
            </div>
          </div>
        )}

        <AlertDialog
          open={deleteOpen}
          onOpenChange={(o) => {
            setDeleteOpen(o);
            if (!o) setDeleteConfirmed(false);
          }}
        >
          <AlertDialogContent className="max-w-lg">
            <AlertDialogHeader>
              <AlertDialogTitle>Arquivar e limpar esta carteira?</AlertDialogTitle>
              <AlertDialogDescription asChild>
                <div className="space-y-3 text-left text-sm text-foreground">
                  {deletePreviewLoading ? (
                    <p>Calculando impacto...</p>
                  ) : deletePreview?.error === "forbidden" ? (
                    <p>Você não tem permissão para arquivar carteiras.</p>
                  ) : deletePreview?.error === "not_found" ? (
                    <p>Carteira não encontrada.</p>
                  ) : deletePreview?.already_archived ? (
                    <p>Esta carteira já está arquivada.</p>
                  ) : (
                    <>
                      <p>
                        Esta ação roda em uma única transação no banco. Dívidas e cases desta carteira serão
                        encerrados (soft-delete). Lotes de importação ligados a esta carteira serão apagados.
                      </p>
                      <ul className="list-disc space-y-1 pl-5">
                        <li>
                          Dívidas a encerrar:{" "}
                          <span className="font-semibold">{deletePreview?.debts_to_remove ?? 0}</span>
                        </li>
                        <li>
                          Cases a encerrar:{" "}
                          <span className="font-semibold">{deletePreview?.cases_to_remove ?? 0}</span>
                        </li>
                        <li>
                          Devedores órfãos (sem vínculo ativo em outra carteira) também arquivados:{" "}
                          <span className="font-semibold">{deletePreview?.orphan_debtors ?? 0}</span>
                        </li>
                      </ul>
                      <p className="text-muted-foreground">
                        Devedores que ainda tiverem dívidas ou cases ativos em outras carteiras serão preservados.
                      </p>
                      <div className="flex items-start gap-2 pt-2">
                        <Checkbox
                          id="del-ack"
                          checked={deleteConfirmed}
                          onCheckedChange={(v) => setDeleteConfirmed(v === true)}
                        />
                        <label htmlFor="del-ack" className="text-sm leading-tight cursor-pointer">
                          Entendo que a carteira será arquivada e os dados listados acima serão afetados.
                        </label>
                      </div>
                    </>
                  )}
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deletePortfolio.isPending}>Cancelar</AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={
                  deletePreviewLoading ||
                  deletePortfolio.isPending ||
                  !!deletePreview?.error ||
                  deletePreview?.already_archived ||
                  !deleteConfirmed
                }
                onClick={() => deletePortfolio.mutate()}
              >
                {deletePortfolio.isPending ? "Processando..." : "Confirmar arquivamento"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <AlertDialog open={!!removeCaseId} onOpenChange={(o) => { if (!o) setRemoveCaseId(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remover devedor da carteira?</AlertDialogTitle>
              <AlertDialogDescription>
                Tem certeza que deseja remover <strong>{removeCaseName}</strong> desta carteira? Esta ação não pode ser desfeita.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={removeCase.isPending}>Cancelar</AlertDialogCancel>
              <Button
                variant="destructive"
                disabled={removeCase.isPending}
                onClick={() => removeCaseId && removeCase.mutate(removeCaseId)}
              >
                {removeCase.isPending ? "Removendo..." : "Remover"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {portfolioQuery.isLoading ? (
          <Card>
            <CardHeader className="space-y-3">
              <Skeleton className="h-8 w-72" />
              <Skeleton className="h-4 w-96" />
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              {[0, 1, 2].map(i => <Skeleton key={i} className="h-20 w-full" />)}
            </CardContent>
          </Card>
        ) : portfolioQuery.isError ? (
          <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-destructive">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="font-medium">Erro ao carregar carteira.</p>
          </div>
        ) : portfolioQuery.data ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-2xl">{portfolioQuery.data.name}</CardTitle>
              <CardDescription className="space-y-1">
                <p>{portfolioQuery.data.store_name?.trim() || "Sem nome de loja / empresa."}</p>
                {portfolioQuery.data.cnpj && (
                  <p className="text-xs font-mono text-foreground">
                    CNPJ: {cnpjStoredToMasked(portfolioQuery.data.cnpj)}
                  </p>
                )}
                {(() => {
                  const d = portfolioQuery.data;
                  const parts = [
                    [d.address_street, d.address_number].filter(Boolean).join(", "),
                    d.address_district,
                    [d.city, d.state].filter(Boolean).join(" - "),
                    d.address_postal_code ? `CEP ${d.address_postal_code.replace(/\D/g, "").length === 8 ? `${d.address_postal_code.replace(/\D/g, "").slice(0, 5)}-${d.address_postal_code.replace(/\D/g, "").slice(5)}` : d.address_postal_code}` : "",
                  ].filter(Boolean);
                  if (parts.length === 0) return null;
                  return <p className="text-xs text-muted-foreground">{parts.join(" — ")}</p>;
                })()}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-3">
              <div className="rounded-lg border p-4">
                <p className="text-sm text-muted-foreground">Data de criacao</p>
                <p className="mt-1 font-medium">{formatDate(portfolioQuery.data.created_at)}</p>
              </div>
              <div className="rounded-lg border p-4">
                <p className="text-sm text-muted-foreground">Tenant ID</p>
                <p className="mt-1 break-all font-medium">{portfolioQuery.data.tenant_id}</p>
              </div>
              <div className="rounded-lg border p-4">
                <p className="text-sm text-muted-foreground">Total de cases</p>
                <p className="mt-1 font-medium">{cases.length}</p>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* ── Portfolio Financial Metrics ── */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-lg border p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Valor Principal</p>
                {metricsQuery.isLoading ? (
                  <Skeleton className="h-7 w-36 mt-1" />
                ) : (
                  <p className="text-2xl font-semibold tracking-tight mt-1">
                    {formatCurrency(metricsQuery.data?.valor_principal ?? 0)}
                  </p>
                )}
                <p className="text-xs text-muted-foreground mt-1">Total face value</p>
              </div>
              <DollarSign className="h-5 w-5 text-muted-foreground shrink-0" />
            </div>
          </div>

          <div className="rounded-lg border p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Valor com Juros</p>
                {metricsQuery.isLoading ? (
                  <Skeleton className="h-7 w-36 mt-1" />
                ) : (
                  <p className="text-2xl font-semibold tracking-tight mt-1 text-amber-700">
                    {formatCurrency(metricsQuery.data?.valor_com_juros ?? 0)}
                  </p>
                )}
                <p className="text-xs text-muted-foreground mt-1">0,40%/dia · carência 2 dias</p>
              </div>
              <TrendingUp className="h-5 w-5 text-muted-foreground shrink-0" />
            </div>
          </div>

          <div className="rounded-lg border p-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-muted-foreground mb-1">Média de Atraso</p>
                {metricsQuery.isLoading ? (
                  <Skeleton className="h-7 w-24 mt-1" />
                ) : (
                  <p className="text-2xl font-semibold tracking-tight mt-1">
                    {Math.round(metricsQuery.data?.media_atraso ?? 0)} dias
                  </p>
                )}
                <p className="text-xs text-muted-foreground mt-1">Média da carteira</p>
              </div>
              <Clock className="h-5 w-5 text-muted-foreground shrink-0" />
            </div>
          </div>
        </div>

        {casesQuery.isLoading ? (
          <Card>
            <CardHeader><Skeleton className="h-7 w-48" /></CardHeader>
            <CardContent className="space-y-3">
              {[0, 1, 2, 3, 4, 5].map(i => (
                <div key={i} className="grid grid-cols-4 gap-3">
                  {[0, 1, 2, 3].map(j => <Skeleton key={j} className="h-10 w-full" />)}
                </div>
              ))}
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Cases vinculados</CardTitle>
              <CardDescription>Lista de devedores desta carteira.</CardDescription>
            </CardHeader>
            <CardContent>
              {cases.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-14 text-center">
                  <FolderOpen className="mb-3 h-10 w-10 text-muted-foreground" />
                  <p className="text-lg font-semibold">Nenhum case vinculado</p>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Devedor</TableHead>
                          <TableHead>CPF</TableHead>
                          <TableHead>Telefone</TableHead>
                          <TableHead>Valor</TableHead>
                          <TableHead>Estagio</TableHead>
                          <TableHead>Criado em</TableHead>
                          <TableHead className="w-12"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {paginatedCases.map((item) => (
                          <TableRow key={item.id}>
                            <TableCell className="font-medium">{item.debtors?.name || "Nao informado"}</TableCell>
                            <TableCell>{formatDocument(item.debtors?.document_number ?? null)}</TableCell>
                            <TableCell>{item.debtors?.phone_primary || "-"}</TableCell>
                            <TableCell>{formatCurrency(item.total_debt)}</TableCell>
                            <TableCell>
                              <Badge variant={getStatusVariant(item.stage)}>
                                {item.stage?.replace(/_/g, " ") || "sem estagio"}
                              </Badge>
                            </TableCell>
                            <TableCell>{formatDate(item.created_at)}</TableCell>
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive hover:text-destructive"
                                onClick={() => setRemoveCaseId(item.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  {totalPages > 1 && (
                    <Pagination>
                      <PaginationContent>
                        <PaginationItem>
                          <PaginationPrevious
                            href="#"
                            onClick={(e) => { e.preventDefault(); setPage((p) => Math.max(1, p - 1)); }}
                            aria-disabled={page === 1}
                            className={page === 1 ? "pointer-events-none opacity-50" : ""}
                          />
                        </PaginationItem>
                        {visiblePages.map((n) => (
                          <PaginationItem key={n}>
                            <PaginationLink
                              href="#"
                              isActive={page === n}
                              onClick={(e) => { e.preventDefault(); setPage(n); }}
                            >
                              {n}
                            </PaginationLink>
                          </PaginationItem>
                        ))}
                        <PaginationItem>
                          <PaginationNext
                            href="#"
                            onClick={(e) => { e.preventDefault(); setPage((p) => Math.min(totalPages, p + 1)); }}
                            aria-disabled={page === totalPages}
                            className={page === totalPages ? "pointer-events-none opacity-50" : ""}
                          />
                        </PaginationItem>
                      </PaginationContent>
                    </Pagination>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {portfolioQuery.data && (
        <AddDebtorToPortfolioModal
          open={addDebtorOpen}
          onOpenChange={setAddDebtorOpen}
          portfolioId={id!}
          tenantId={portfolioQuery.data.tenant_id}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ["portfolio-cases", id] });
            queryClient.invalidateQueries({ queryKey: ["portfolio-metrics", id] });
            queryClient.invalidateQueries({ queryKey: ["portfolio-detail", id] });
          }}
        />
      )}
    </AppLayout>
  );
}
