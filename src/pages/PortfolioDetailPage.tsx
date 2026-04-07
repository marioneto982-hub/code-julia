import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, FolderOpen, DollarSign, TrendingUp, Clock } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from "@/components/ui/pagination";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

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
  created_at: string;
};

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
  const [page, setPage] = useState(1);

  const portfolioQuery = useQuery({
    queryKey: ["portfolio-detail", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("client_portfolios")
        .select("id, tenant_id, name, store_name, created_at")
        .eq("id", id as string)
        .single();
      if (error) throw error;
      return data as PortfolioRow;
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
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as CaseRow[];
    },
  });

  const metricsQuery = useQuery<PortfolioMetrics>({
    queryKey: ["portfolio-metrics", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_portfolio_metrics", {
        p_tenant_id: null,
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

  const cases = casesQuery.data ?? [];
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
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Detalhes da carteira</h1>
            <p className="text-muted-foreground">Cases vinculados e informacoes da carteira.</p>
          </div>
          <Button variant="outline" onClick={() => navigate("/portfolios")}>
            <ArrowLeft className="mr-2 h-4 w-4" />Voltar
          </Button>
        </div>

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
              <CardDescription>{portfolioQuery.data.store_name?.trim() || "Sem nome de loja."}</CardDescription>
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
    </AppLayout>
  );
}
