import { useState, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  resolveStage, getStageColor, formatCurrency, PIPELINE_STAGES,
} from "@/lib/case-pipeline";
import { SensitiveData } from "@/components/auth/SensitiveData";
import {
  ArrowLeft, Upload, Building2, Briefcase, Users, DollarSign,
  TrendingUp, Search, ChevronRight, AlertTriangle,
  CheckCircle, XCircle, Archive,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ClientPortfolio {
  id: string;
  name: string;
  store_name: string | null;
  cnpj: string | null;
  city: string | null;
  state: string | null;
  juros_diario: number;
  carencia_dias: number;
  status: string;
}

interface CaseRow {
  id: string;
  stage: string | null;
  priority: string | null;
  total_debt: number | null;
  debts_count: number | null;
  debtor_id: string | null;
  created_at: string;
  debtors: { name: string; document_number: string } | null;
}

// ─── Status config ────────────────────────────────────────────────────────────

const statusConfig: Record<string, {
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
  icon: typeof CheckCircle;
}> = {
  ativa:     { label: "Ativa",     variant: "default",     icon: CheckCircle },
  inativa:   { label: "Inativa",   variant: "secondary",   icon: XCircle },
  arquivada: { label: "Arquivada", variant: "outline",      icon: Archive },
};

const priorityConfig: Record<string, { label: string; cls: string }> = {
  critical: { label: "Crítica", cls: "bg-red-600 text-white" },
  high:     { label: "Alta",    cls: "bg-orange-500 text-white" },
  alta:     { label: "Alta",    cls: "bg-orange-500 text-white" },
  medium:   { label: "Média",   cls: "bg-amber-400 text-amber-900" },
  media:    { label: "Média",   cls: "bg-amber-400 text-amber-900" },
  low:      { label: "Baixa",   cls: "bg-muted text-muted-foreground" },
  baixa:    { label: "Baixa",   cls: "bg-muted text-muted-foreground" },
};

// ─── Hooks ────────────────────────────────────────────────────────────────────

function usePortfolio(id: string, tenantId: string | null) {
  return useQuery<ClientPortfolio | null>({
    queryKey: ["client_portfolio", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_portfolios")
        .select("id, name, store_name, cnpj, city, state, juros_diario, carencia_dias, status")
        .eq("id", id)
        .eq("tenant_id", tenantId!)
        .maybeSingle();
      if (error) throw error;
      return data as ClientPortfolio | null;
    },
    enabled: !!tenantId && !!id,
  });
}

function usePortfolioCases(portfolioId: string, tenantId: string | null) {
  return useQuery<CaseRow[]>({
    queryKey: ["portfolio_cases", portfolioId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("collection_cases")
        .select("id, stage, priority, total_debt, debts_count, debtor_id, created_at, debtors(name, document_number)")
        .eq("portfolio_id", portfolioId)
        .eq("tenant_id", tenantId!)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as CaseRow[];
    },
    enabled: !!tenantId && !!portfolioId,
  });
}

// ─── Summary Cards ────────────────────────────────────────────────────────────

function SummaryCards({ cases }: { cases: CaseRow[] }) {
  const totalDebt    = cases.reduce((s, c) => s + (c.total_debt ?? 0), 0);
  const uniqueDebtors = new Set(cases.map(c => c.debtor_id).filter(Boolean)).size;
  const recovered    = cases.filter(c => c.stage === "pago" || c.stage === "encerrado");
  const recoveredAmt = recovered.reduce((s, c) => s + (c.total_debt ?? 0), 0);
  const rate = totalDebt > 0 ? ((recoveredAmt / totalDebt) * 100).toFixed(1) : "0.0";

  const stats = [
    { label: "Total de casos",    value: cases.length,                        icon: Briefcase,   color: "text-primary" },
    { label: "Devedores únicos",  value: uniqueDebtors,                        icon: Users,       color: "text-blue-600" },
    { label: "Valor total",       value: formatCurrency(totalDebt),            icon: DollarSign,  color: "text-amber-600" },
    { label: "Taxa de recuperação", value: `${rate}%`,                         icon: TrendingUp,  color: "text-green-600" },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {stats.map(s => (
        <Card key={s.label}>
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className={`p-2 rounded-lg bg-muted ${s.color}`}>
                <s.icon className="h-4 w-4" />
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground">{s.label}</p>
                <p className="font-bold text-sm">{s.value}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ─── Case Row ─────────────────────────────────────────────────────────────────

function CaseItem({ c }: { c: CaseRow }) {
  const navigate = useNavigate();
  const stage = resolveStage(c.stage);
  const pri   = priorityConfig[c.priority ?? "medium"] ?? priorityConfig.medium;

  return (
    <Card
      className="hover:shadow-md transition-shadow cursor-pointer group"
      onClick={() => navigate(`/cases/${c.id}`)}
    >
      <CardContent className="p-4">
        <div className="flex items-center gap-4">
          <div
            className={`h-10 w-1 rounded-full shrink-0 ${
              c.priority === "critical" || c.priority === "high" || c.priority === "alta"
                ? "bg-destructive"
                : c.priority === "medium" || c.priority === "media"
                ? "bg-amber-400"
                : "bg-muted"
            }`}
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <h3 className="font-semibold text-sm">{c.debtors?.name ?? "Devedor"}</h3>
              <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium ${getStageColor(stage.color)}`}>
                {stage.name}
              </span>
              <span className={`inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-medium ${pri.cls}`}>
                {pri.label}
              </span>
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <SensitiveData value={c.debtors?.document_number ?? ""} type="cpf" />
              <span>{c.debts_count ?? 0} dívida{(c.debts_count ?? 0) !== 1 ? "s" : ""}</span>
            </div>
          </div>
          <div className="text-right shrink-0 flex items-center gap-2">
            <p className="font-bold text-sm">{formatCurrency(c.total_debt ?? 0)}</p>
            <ChevronRight className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function PortfolioDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { tenantId } = useAuth();

  const [search, setSearch]           = useState("");
  const [stageFilter, setStageFilter] = useState("all");

  const { data: portfolio, isLoading: loadingPortfolio, isError: portfolioError } =
    usePortfolio(id!, tenantId ?? null);

  const { data: cases = [], isLoading: loadingCases, isError: casesError } =
    usePortfolioCases(id!, tenantId ?? null);

  const filtered = useMemo(() => {
    return cases.filter(c => {
      if (stageFilter !== "all" && c.stage !== stageFilter) return false;
      if (search) {
        const s = search.toLowerCase();
        return (
          (c.debtors?.name?.toLowerCase().includes(s) ?? false) ||
          (c.debtors?.document_number?.includes(s) ?? false)
        );
      }
      return true;
    });
  }, [cases, stageFilter, search]);

  if (loadingPortfolio) {
    return (
      <AppLayout>
        <div className="space-y-4">
          <Skeleton className="h-8 w-64" />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[1,2,3,4].map(i => <Skeleton key={i} className="h-24 w-full" />)}
          </div>
        </div>
      </AppLayout>
    );
  }

  if (portfolioError || !portfolio) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-destructive">
          <AlertTriangle className="h-8 w-8" />
          <p className="font-medium">Carteira não encontrada</p>
          <Button variant="outline" onClick={() => navigate("/portfolios")}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Voltar para Carteiras
          </Button>
        </div>
      </AppLayout>
    );
  }

  const cfg = statusConfig[portfolio.status] ?? statusConfig.inativa;
  const StatusIcon = cfg.icon;

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* ── Header ── */}
        <div className="flex items-start justify-between flex-wrap gap-3">
          <div className="space-y-1">
            {/* Back link */}
            <Link
              to="/portfolios"
              className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors mb-1"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Carteiras
            </Link>

            <div className="flex items-center gap-2 flex-wrap">
              <Building2 className="h-5 w-5 text-muted-foreground" />
              <h1 className="text-2xl font-bold tracking-tight">{portfolio.name}</h1>
              <Badge variant={cfg.variant} className="gap-1">
                <StatusIcon className="h-3 w-3" />
                {cfg.label}
              </Badge>
            </div>

            {(portfolio.store_name || portfolio.city || portfolio.state) && (
              <p className="text-sm text-muted-foreground">
                {[portfolio.store_name, portfolio.city, portfolio.state]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
          </div>

          {/* Actions */}
          <Button
            className="gap-2"
            onClick={() => navigate(`/import/parcelas?portfolio_id=${portfolio.id}`)}
          >
            <Upload className="h-4 w-4" />
            Importar
          </Button>
        </div>

        {/* ── Summary cards ── */}
        {loadingCases ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[1,2,3,4].map(i => <Skeleton key={i} className="h-24 w-full" />)}
          </div>
        ) : (
          <SummaryCards cases={cases} />
        )}

        {/* ── Financial params strip ── */}
        <Card>
          <CardContent className="p-4 flex items-center gap-6 flex-wrap">
            <div className="text-sm">
              <span className="text-muted-foreground">Juros diário: </span>
              <span className="font-semibold">{portfolio.juros_diario}%</span>
            </div>
            <div className="text-sm">
              <span className="text-muted-foreground">Carência: </span>
              <span className="font-semibold">{portfolio.carencia_dias} dias</span>
            </div>
            {portfolio.cnpj && (
              <div className="text-sm">
                <span className="text-muted-foreground">CNPJ: </span>
                <span className="font-semibold">{portfolio.cnpj}</span>
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Cases list ── */}
        <div className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="font-semibold text-base">
              Casos vinculados
              {!loadingCases && (
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {filtered.length}{cases.length !== filtered.length ? ` de ${cases.length}` : ""}
                </span>
              )}
            </h2>

            {/* Filters */}
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Buscar nome ou CPF..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="pl-8 h-8 text-sm"
                />
              </div>
              <Select value={stageFilter} onValueChange={setStageFilter}>
                <SelectTrigger className="w-44 h-8 text-sm">
                  <SelectValue placeholder="Estágio" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os estágios</SelectItem>
                  {PIPELINE_STAGES.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {loadingCases && (
            <div className="space-y-2">
              {[1,2,3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
            </div>
          )}

          {!loadingCases && casesError && (
            <Card>
              <CardContent className="p-6 text-center text-destructive flex flex-col items-center gap-2">
                <AlertTriangle className="h-5 w-5" />
                <span className="text-sm">Erro ao carregar casos</span>
              </CardContent>
            </Card>
          )}

          {!loadingCases && !casesError && filtered.length === 0 && (
            <Card>
              <CardContent className="p-10 text-center">
                <Briefcase className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
                <p className="font-medium text-sm">
                  {cases.length === 0
                    ? "Nenhum caso vinculado a esta carteira"
                    : "Nenhum caso encontrado para os filtros aplicados"}
                </p>
                {cases.length === 0 && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-3 gap-2"
                    onClick={() => navigate(`/import/parcelas?portfolio_id=${portfolio.id}`)}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Importar casos para esta carteira
                  </Button>
                )}
              </CardContent>
            </Card>
          )}

          {!loadingCases && !casesError && filtered.length > 0 && (
            <div className="grid gap-2">
              {filtered.map(c => <CaseItem key={c.id} c={c} />)}
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
