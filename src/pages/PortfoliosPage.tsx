import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import {
  Building2, Plus, Search, Upload, AlertTriangle,
  CheckCircle, XCircle, Archive,
} from "lucide-react";
import { formatCnpjMaskedInput } from "@/lib/cnpj-format";
import { validatePortfolioDocumentFields } from "@/lib/portfolio-document-validation";
import { useCNPJLookup } from "@/hooks/useCNPJLookup";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ClientPortfolio {
  id: string;
  tenant_id: string;
  name: string;
  store_name: string | null;
  cnpj: string | null;
  city: string | null;
  state: string | null;
  address_street: string | null;
  address_number: string | null;
  address_district: string | null;
  address_postal_code: string | null;
  juros_diario: number;
  carencia_dias: number;
  multa_percentual: number;
  status: string;
  created_at: string;
}

interface PortfolioForm {
  name: string;
  store_name: string;
  cnpj: string;
  address_street: string;
  address_number: string;
  address_district: string;
  city: string;
  state: string;
  address_postal_code: string;
  juros_diario: string;
  carencia_dias: string;
  multa_percentual: string;
}

const EMPTY_FORM: PortfolioForm = {
  name: "",
  store_name: "",
  cnpj: "",
  address_street: "",
  address_number: "",
  address_district: "",
  city: "",
  state: "",
  address_postal_code: "",
  juros_diario: "0.1",
  carencia_dias: "2",
  multa_percentual: "0",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatCnpj(v: string | null) {
  if (!v) return "—";
  const d = v.replace(/\D/g, "");
  if (d.length === 14)
    return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return v;
}

const statusConfig: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; icon: typeof CheckCircle }> = {
  ativa:     { label: "Ativa",     variant: "default",     icon: CheckCircle },
  inativa:   { label: "Inativa",   variant: "secondary",   icon: XCircle },
  arquivada: { label: "Arquivada", variant: "outline",      icon: Archive },
};

// ─── Hooks ────────────────────────────────────────────────────────────────────

function usePortfolios(tenantId: string | null) {
  return useQuery<ClientPortfolio[]>({
    queryKey: ["client_portfolios", tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_portfolios")
        .select("*")
        .eq("tenant_id", tenantId!)
        .neq("status", "arquivada")
        .order("name");
      if (error) throw error;
      return (data ?? []) as unknown as ClientPortfolio[];
    },
    enabled: !!tenantId,
  });
}

function useCreatePortfolio(tenantId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (form: PortfolioForm & { cnpjDigits: string; cepDigits: string }) => {
      const { error } = await supabase.from("client_portfolios").insert({
        tenant_id: tenantId!,
        name: form.name.trim(),
        store_name: form.store_name.trim() || null,
        cnpj: form.cnpjDigits,
        city: form.city.trim() || null,
        state: form.state.trim().toUpperCase().slice(0, 2) || null,
        address_street: form.address_street.trim() || null,
        address_number: form.address_number.trim() || null,
        address_district: form.address_district.trim() || null,
        address_postal_code: form.cepDigits,
        juros_diario: parseFloat(form.juros_diario) || 0.1,
        carencia_dias: parseInt(form.carencia_dias, 10) || 2,
        multa_percentual: parseFloat(form.multa_percentual) || 0,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["client_portfolios"] }),
  });
}

// ─── New Portfolio Dialog ─────────────────────────────────────────────────────

function NewPortfolioDialog({ tenantId }: { tenantId: string | null }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<PortfolioForm>(EMPTY_FORM);
  const { toast } = useToast();
  const create = useCreatePortfolio(tenantId);
  const cnpjLookup = useCNPJLookup();

  function set(field: keyof PortfolioForm, value: string) {
    setForm(f => ({ ...f, [field]: value }));
  }

  async function handleCNPJLookup() {
    const data = await cnpjLookup.lookup(form.cnpj);
    if (!data) return;
    setForm(f => ({
      ...f,
      store_name: data.razao_social || f.store_name,
      address_street: data.logradouro || f.address_street,
      address_number: data.numero || f.address_number,
      address_district: data.bairro || f.address_district,
      city: data.municipio || f.city,
      state: data.uf || f.state,
      address_postal_code: data.cep.length === 8 ? `${data.cep.slice(0, 5)}-${data.cep.slice(5)}` : data.cep || f.address_postal_code,
    }));
    toast({ title: "CNPJ encontrado", description: data.razao_social });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const doc = validatePortfolioDocumentFields({
      name: form.name,
      store_name: form.store_name,
      cnpjMaskedOrDigits: form.cnpj,
      address_street: form.address_street,
      address_number: form.address_number,
      address_district: form.address_district,
      city: form.city,
      state: form.state,
      address_postal_code: form.address_postal_code,
    });
    if (!doc.ok) {
      toast({ title: "Dados incompletos", description: (doc as any).message, variant: "destructive" });
      return;
    }
    const juros = parseFloat(form.juros_diario.replace(",", "."));
    if (!Number.isFinite(juros) || juros < 0) {
      toast({ title: "Juros diário inválido", variant: "destructive" });
      return;
    }
    const carencia = parseInt(form.carencia_dias, 10);
    if (!Number.isFinite(carencia) || carencia < 0) {
      toast({ title: "Carência inválida", variant: "destructive" });
      return;
    }
    try {
      const cepDigits = form.address_postal_code.replace(/\D/g, "");
      await create.mutateAsync({ ...form, cnpjDigits: doc.cnpjDigits, cepDigits });
      toast({ title: "Carteira criada com sucesso!" });
      setForm(EMPTY_FORM);
      setOpen(false);
    } catch (err) {
      toast({ title: "Erro ao criar carteira", description: String(err), variant: "destructive" });
    }
  }

  return (
    <Dialog open={open} onOpenChange={o => { setOpen(o); if (!o) setForm(EMPTY_FORM); }}>
      <DialogTrigger asChild>
        <Button className="gap-2">
          <Plus className="h-4 w-4" />
          Nova Carteira
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nova Carteira de Cliente</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Preencha o credor por completo; esses dados entram automaticamente no termo de confissão de dívida.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1">
              <Label htmlFor="cp-name">Nome da carteira (operacional) *</Label>
              <Input
                id="cp-name"
                value={form.name}
                onChange={e => set("name", e.target.value)}
                placeholder="Ex.: Lojas Rede Sul Q1/2025"
              />
            </div>

            <div className="col-span-2 space-y-1">
              <Label htmlFor="cp-cnpj">CNPJ *</Label>
              <div className="flex gap-2">
                <Input
                  id="cp-cnpj"
                  inputMode="numeric"
                  autoComplete="off"
                  value={form.cnpj}
                  onChange={e => set("cnpj", formatCnpjMaskedInput(e.target.value))}
                  placeholder="00.000.000/0001-00"
                  className="flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={cnpjLookup.loading || form.cnpj.replace(/\D/g, "").length !== 14}
                  onClick={handleCNPJLookup}
                  className="shrink-0"
                >
                  {cnpjLookup.loading ? "Buscando..." : "Buscar"}
                </Button>
              </div>
              {cnpjLookup.error && (
                <p className="text-xs text-destructive">{cnpjLookup.error}</p>
              )}
            </div>

            <div className="col-span-2 space-y-1">
              <Label htmlFor="cp-store">Razão Social (credor no contrato) *</Label>
              <Input
                id="cp-store"
                value={form.store_name}
                onChange={e => set("store_name", e.target.value)}
                placeholder="Preenchido automaticamente pelo CNPJ"
              />
            </div>

            <div className="col-span-2 space-y-1">
              <Label htmlFor="cp-street">Logradouro *</Label>
              <Input
                id="cp-street"
                value={form.address_street}
                onChange={e => set("address_street", e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-num">Número *</Label>
              <Input
                id="cp-num"
                value={form.address_number}
                onChange={e => set("address_number", e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cp-dist">Bairro *</Label>
              <Input
                id="cp-dist"
                value={form.address_district}
                onChange={e => set("address_district", e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-city">Cidade *</Label>
              <Input
                id="cp-city"
                value={form.city}
                onChange={e => set("city", e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cp-state">UF *</Label>
              <Input
                id="cp-state"
                value={form.state}
                onChange={e => set("state", e.target.value.toUpperCase().slice(0, 2))}
                placeholder="SP"
                maxLength={2}
              />
            </div>

            <div className="col-span-2 space-y-1">
              <Label htmlFor="cp-cep">CEP *</Label>
              <Input
                id="cp-cep"
                inputMode="numeric"
                value={form.address_postal_code}
                onChange={e => {
                  const d = e.target.value.replace(/\D/g, "").slice(0, 8);
                  setForm(f => ({
                    ...f,
                    address_postal_code: d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`,
                  }));
                }}
                placeholder="00000-000"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-juros">Juros diário (%)</Label>
              <Input
                id="cp-juros"
                type="number"
                min="0"
                step="0.01"
                value={form.juros_diario}
                onChange={e => set("juros_diario", e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-carencia">Carência (dias)</Label>
              <Input
                id="cp-carencia"
                type="number"
                min="0"
                step="1"
                value={form.carencia_dias}
                onChange={e => set("carencia_dias", e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-multa">Multa (%)</Label>
              <Input
                id="cp-multa"
                type="number"
                min="0"
                step="0.01"
                value={form.multa_percentual}
                onChange={e => set("multa_percentual", e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Criando..." : "Criar Carteira"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Portfolio Card ───────────────────────────────────────────────────────────

function PortfolioCard({ p }: { p: ClientPortfolio }) {
  const navigate = useNavigate();
  const cfg = statusConfig[p.status] ?? statusConfig.inativa;
  const StatusIcon = cfg.icon;

  return (
    <Card
      className="hover:shadow-md transition-shadow cursor-pointer"
      onClick={() => navigate(`/portfolios/${p.id}`)}
    >
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0 space-y-2">
            {/* Title */}
            <div className="flex items-center gap-2 flex-wrap">
              <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
              <h3 className="font-semibold text-sm leading-tight truncate">{p.name}</h3>
              <Badge variant={cfg.variant} className="gap-1 text-[10px]">
                <StatusIcon className="h-3 w-3" />
                {cfg.label}
              </Badge>
            </div>

            {/* Store / CNPJ */}
            {(p.store_name || p.cnpj) && (
              <p className="text-xs text-muted-foreground">
                {p.store_name && <span className="font-medium text-foreground">{p.store_name}</span>}
                {p.cnpj && <span className="ml-1">({formatCnpj(p.cnpj)})</span>}
              </p>
            )}

            {/* Location */}
            {(p.city || p.state) && (
              <p className="text-xs text-muted-foreground">
                {[p.city, p.state].filter(Boolean).join(" — ")}
              </p>
            )}

            {/* Financial params */}
            <div className="flex items-center gap-4 flex-wrap">
              <span className="text-xs text-muted-foreground">
                Juros: <span className="font-medium text-foreground">{p.juros_diario}%/dia</span>
              </span>
              <span className="text-xs text-muted-foreground">
                Carência: <span className="font-medium text-foreground">{p.carencia_dias} dias</span>
              </span>
              {(p.multa_percentual ?? 0) > 0 && (
                <span className="text-xs text-muted-foreground">
                  Multa: <span className="font-medium text-foreground">{p.multa_percentual}%</span>
                </span>
              )}
            </div>
          </div>

          {/* Import button — stopPropagation so card click doesn't fire */}
          <Button
            size="sm"
            variant="outline"
            className="shrink-0 gap-1.5"
            onClick={e => { e.stopPropagation(); navigate(`/import/parcelas?portfolio_id=${p.id}`); }}
          >
            <Upload className="h-3.5 w-3.5" />
            Importar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function PortfoliosPage() {
  const { tenantId } = useAuth();
  const { data: portfolios = [], isLoading, isError, error } = usePortfolios(tenantId ?? null);
  const [search, setSearch] = useState("");
  /** Padrão: oculta arquivadas; use "all" para incluir todas. */
  const [statusFilter, setStatusFilter] = useState("operational");

  const filtered = useMemo(() => {
    return portfolios.filter(p => {
      if (statusFilter === "operational" && p.status === "arquivada") return false;
      if (statusFilter !== "all" && statusFilter !== "operational" && p.status !== statusFilter) return false;
      if (search) {
        const s = search.toLowerCase();
        return (
          p.name.toLowerCase().includes(s) ||
          (p.store_name?.toLowerCase().includes(s) ?? false) ||
          (p.cnpj?.includes(s) ?? false) ||
          (p.city?.toLowerCase().includes(s) ?? false)
        );
      }
      return true;
    });
  }, [portfolios, search, statusFilter]);

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Carteiras de Clientes</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {isLoading
                ? "Carregando..."
                : `${portfolios.length} carteira${portfolios.length !== 1 ? "s" : ""} cadastrada${portfolios.length !== 1 ? "s" : ""}`}
            </p>
          </div>
          <NewPortfolioDialog tenantId={tenantId ?? null} />
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nome, loja, CNPJ ou cidade..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="operational">Em operação (sem arquivadas)</SelectItem>
              <SelectItem value="all">Todos (inclui arquivadas)</SelectItem>
              <SelectItem value="ativa">Ativa</SelectItem>
              <SelectItem value="inativa">Inativa</SelectItem>
              <SelectItem value="arquivada">Arquivada</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Loading */}
        {isLoading && (
          <div className="grid gap-3">
            {[1, 2, 3].map(i => (
              <Card key={i}>
                <CardContent className="p-5">
                  <Skeleton className="h-20 w-full" />
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Error */}
        {!isLoading && isError && (
          <Card>
            <CardContent className="p-8 text-center text-destructive flex flex-col items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              <span>{(error as Error)?.message ?? "Erro ao carregar carteiras."}</span>
            </CardContent>
          </Card>
        )}

        {/* Empty */}
        {!isLoading && !isError && filtered.length === 0 && (
          <Card>
            <CardContent className="p-12 text-center">
              <Building2 className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
              <p className="font-medium text-sm">
                {portfolios.length === 0
                  ? "Nenhuma carteira cadastrada"
                  : "Nenhuma carteira encontrada para os filtros aplicados"}
              </p>
              {portfolios.length === 0 && (
                <p className="text-xs text-muted-foreground mt-1">
                  Clique em "Nova Carteira" para começar.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {/* List */}
        {!isLoading && !isError && filtered.length > 0 && (
          <div className="grid gap-3">
            {filtered.map(p => (
              <PortfolioCard key={p.id} p={p} />
            ))}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
