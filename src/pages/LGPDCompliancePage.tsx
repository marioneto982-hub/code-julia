import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingState } from "@/components/ui/loading-state";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Shield, Download, AlertTriangle, Eye } from "lucide-react";

type LgpdDebtor = {
  id: string;
  name: string;
  document_number: string;
  lgpd_consent_basis: string | null;
  lgpd_deletion_requested: boolean | null;
  lgpd_deletion_requested_at: string | null;
  lgpd_deletion_processed: boolean | null;
  lgpd_deletion_processed_at: string | null;
  lgpd_opt_out: boolean | null;
};

type DebtLite = {
  debtor_id: string;
  status: string | null;
  deleted_at: string | null;
};

type ExportLite = {
  created_at: string;
};

type RequestRow = {
  id: string;
  debtorId: string;
  name: string;
  document: string;
  requestedAt: string | null;
  processedAt: string | null;
  status: "pending" | "processed";
  hasActiveDebt: boolean;
  consentBasis: string | null;
  optedOut: boolean;
};

const ACTIVE_DEBT_STATUSES = new Set(["aberta", "em_negociacao", "acordo_firmado", "judicial"]);

export default function LGPDCompliancePage() {
  const { tenantId } = useAuth();
  const navigate = useNavigate();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["lgpd-compliance", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const [debtorsRes, debtsRes, exportsRes] = await Promise.all([
        supabase
          .from("debtors")
          .select("id, name, document_number, lgpd_consent_basis, lgpd_deletion_requested, lgpd_deletion_requested_at, lgpd_deletion_processed, lgpd_deletion_processed_at, lgpd_opt_out")
          .eq("tenant_id", tenantId!)
          .is("deleted_at", null)
          .order("lgpd_deletion_requested_at", { ascending: false }),
        supabase
          .from("debts")
          .select("debtor_id, status, deleted_at")
          .eq("tenant_id", tenantId!)
          .is("deleted_at", null),
        supabase
          .from("report_exports")
          .select("created_at")
          .eq("tenant_id", tenantId!)
          .gte("created_at", thirtyDaysAgo.toISOString()),
      ]);

      if (debtorsRes.error) throw debtorsRes.error;
      if (debtsRes.error) throw debtsRes.error;
      if (exportsRes.error) throw exportsRes.error;

      return {
        debtors: (debtorsRes.data ?? []) as LgpdDebtor[],
        debts: (debtsRes.data ?? []) as DebtLite[],
        exports: (exportsRes.data ?? []) as ExportLite[],
      };
    },
  });

  const requests = useMemo(() => {
    if (!data) return [] as RequestRow[];

    const activeDebtors = new Set(
      data.debts
        .filter((debt) => !debt.deleted_at && debt.status && ACTIVE_DEBT_STATUSES.has(debt.status))
        .map((debt) => debt.debtor_id),
    );

    return data.debtors
      .filter((debtor) => debtor.lgpd_deletion_requested || debtor.lgpd_deletion_processed)
      .map((debtor) => ({
        id: debtor.id,
        debtorId: debtor.id,
        name: debtor.name,
        document: debtor.document_number,
        requestedAt: debtor.lgpd_deletion_requested_at,
        processedAt: debtor.lgpd_deletion_processed_at,
        status: debtor.lgpd_deletion_processed ? "processed" : "pending",
        hasActiveDebt: activeDebtors.has(debtor.id),
        consentBasis: debtor.lgpd_consent_basis,
        optedOut: !!debtor.lgpd_opt_out,
      }))
      .sort((a, b) => {
        const aDate = new Date(a.requestedAt ?? 0).getTime();
        const bDate = new Date(b.requestedAt ?? 0).getTime();
        return bDate - aDate;
      });
  }, [data]);

  const metrics = useMemo(() => {
    if (!data) {
      return {
        pendingRequests: 0,
        processedLast30Days: 0,
        debtorsWithLegalRetention: 0,
        exportsLast30Days: 0,
      };
    }

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const debtorsWithActiveDebt = new Set(
      data.debts
        .filter((debt) => !debt.deleted_at && debt.status && ACTIVE_DEBT_STATUSES.has(debt.status))
        .map((debt) => debt.debtor_id),
    );

    return {
      pendingRequests: requests.filter((request) => request.status === "pending").length,
      processedLast30Days: requests.filter(
        (request) => request.processedAt && new Date(request.processedAt) >= thirtyDaysAgo,
      ).length,
      debtorsWithLegalRetention: debtorsWithActiveDebt.size,
      exportsLast30Days: data.exports.length,
    };
  }, [data, requests]);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Conformidade LGPD</h1>
          <p className="text-sm text-muted-foreground mt-1">Monitoramento de solicitações e retenção de dados do tenant</p>
        </div>

        <Card className="border-amber-200 bg-amber-50/60">
          <CardContent className="p-4 text-sm text-amber-800 space-y-1">
            <p className="font-medium">Monitoramento real com limitações explícitas</p>
            <p>
              Esta tela agora usa dados reais do tenant para monitorar solicitações derivadas dos cadastros de devedores e retenção legal por dívida ativa.
              O workflow completo de exportação/processamento LGPD ainda não está automatizado nesta UI.
            </p>
          </CardContent>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[
            { label: "Solicitações Pendentes", value: metrics.pendingRequests },
            { label: "Processadas (30d)", value: metrics.processedLast30Days },
            { label: "Devedores com Retenção Legal", value: metrics.debtorsWithLegalRetention },
            { label: "Dados Exportados (30d)", value: metrics.exportsLast30Days },
          ].map((metric) => (
            <Card key={metric.label}>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground uppercase tracking-wider">{metric.label}</p>
                <p className="text-2xl font-semibold mt-1">{metric.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="text-base flex items-center gap-2">
              <Shield className="h-4 w-4" />
              Solicitações Derivadas de Exclusão de Dados
            </CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading && <LoadingState rows={6} />}

            {isError && (
              <ErrorState
                message={error instanceof Error ? error.message : "Não foi possível carregar os dados de conformidade."}
                onRetry={() => refetch()}
              />
            )}

            {!isLoading && !isError && requests.length === 0 && (
              <EmptyState
                icon={Shield}
                title="Nenhuma solicitação LGPD derivada encontrada"
                description="Não há devedores com exclusão solicitada ou processada neste tenant no momento."
              />
            )}

            {!isLoading && !isError && requests.length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Devedor</TableHead>
                    <TableHead>CPF/CNPJ</TableHead>
                    <TableHead>Solicitado em</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Retenção Legal</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {requests.map((request) => (
                    <TableRow key={request.id}>
                      <TableCell>
                        <div className="space-y-1">
                          <p className="font-medium text-sm">{request.name}</p>
                          <div className="flex gap-1 flex-wrap">
                            {request.optedOut && (
                              <Badge variant="outline" className="text-[10px]">
                                Opt-out ativo
                              </Badge>
                            )}
                            {request.consentBasis && (
                              <Badge variant="secondary" className="text-[10px]">
                                Base: {request.consentBasis}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm font-mono text-muted-foreground">{request.document}</TableCell>
                      <TableCell className="text-sm">
                        {request.requestedAt ? new Date(request.requestedAt).toLocaleDateString("pt-BR") : "—"}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={request.status === "pending" ? "destructive" : "secondary"}
                          className="text-xs"
                        >
                          {request.status === "pending" ? "Pendente" : "Processada"}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {request.hasActiveDebt ? (
                          <span className="flex items-center gap-1 text-xs text-amber-600">
                            <AlertTriangle className="h-3 w-3" />
                            Dívida ativa mantém retenção
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">Sem dívida ativa detectada</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex gap-1 justify-end">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 gap-1"
                            onClick={() => navigate(`/debtors/${request.debtorId}`)}
                          >
                            <Eye className="h-3 w-3" />
                            Ver devedor
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 gap-1" disabled>
                            <Download className="h-3 w-3" />
                            Exportação pendente
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Base Legal para Retenção</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground space-y-2">
            <p>• <strong>Obrigação legal</strong> — Dados mantidos para cumprimento de obrigações legais e regulatórias</p>
            <p>• <strong>Execução contratual</strong> — Dados necessários para execução de contratos de cobrança</p>
            <p>• <strong>Interesse legítimo</strong> — Recuperação de crédito como interesse legítimo documentado</p>
            <p>• <strong>Consentimento</strong> — Quando o cadastro do devedor estiver marcado com base de consentimento</p>
            <p className="pt-2 text-xs">
              O bloqueio ou exportação total de dados ainda depende de workflow operacional adicional. Esta tela não finge executar esse processo.
            </p>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
