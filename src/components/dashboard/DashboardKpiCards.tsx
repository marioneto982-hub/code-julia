import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Bot, QrCode } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { PENDING_AGREEMENT_REVIEW_STATUS } from "@/constants/agreement-review";
import { formatCurrency } from "@/lib/formatting";

export function DashboardKpiCards() {
  const navigate = useNavigate();
  const { tenantId } = useAuth();

  const pendingAgreementsQuery = useQuery<number>({
    queryKey: ["dashboard-kpi-pending-agreements", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("signed_agreements")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!)
        .eq("status", PENDING_AGREEMENT_REVIEW_STATUS);
      if (error) throw error;
      return count ?? 0;
    },
    refetchInterval: 30_000,
  });

  const pixTodayQuery = useQuery<{ count: number; total: number }>({
    queryKey: ["dashboard-kpi-pix-today", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const { data, error } = await supabase
        .from("asaas_payments")
        .select("id, valor")
        .eq("tenant_id", tenantId!)
        .gte("criado_em", startOfDay.toISOString());
      if (error) throw error;
      const payments = data ?? [];
      const total = payments.reduce((sum, item) => sum + Number(item.valor ?? 0), 0);
      return { count: payments.length, total };
    },
    refetchInterval: 60_000,
  });

  const aiConversionQuery = useQuery<{ percentage: number; converted: number; total: number }>({
    queryKey: ["dashboard-kpi-ai-conversion", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const [{ data: sessions, error: sessionsError }, { data: agreements, error: agreementsError }] =
        await Promise.all([
          supabase.from("ai_sessions").select("id, case_id").eq("tenant_id", tenantId!),
          supabase.from("signed_agreements").select("id, caso_id").eq("tenant_id", tenantId!),
        ]);
      if (sessionsError) throw sessionsError;
      if (agreementsError) throw agreementsError;
      const allSessions = sessions ?? [];
      const agreementCaseIds = new Set((agreements ?? []).map((item) => item.caso_id).filter(Boolean));
      const converted = allSessions.filter((s) => agreementCaseIds.has(s.case_id)).length;
      const total = allSessions.length;
      const percentage = total > 0 ? Number(((converted / total) * 100).toFixed(1)) : 0;
      return { percentage, converted, total };
    },
    refetchInterval: 300_000,
  });

  const hasError = pendingAgreementsQuery.isError || pixTodayQuery.isError || aiConversionQuery.isError;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <Card className={pendingAgreementsQuery.data && pendingAgreementsQuery.data > 0 ? "border-destructive/40" : ""}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-base">Acordos Pendentes</CardTitle>
            {(pendingAgreementsQuery.data ?? 0) > 0 && (
              <Badge variant="destructive">{pendingAgreementsQuery.data}</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-3xl font-semibold tracking-tight">
            {pendingAgreementsQuery.isLoading ? "..." : pendingAgreementsQuery.data ?? 0}
          </p>
          <p className="text-sm text-muted-foreground">Acordos aguardando revisao humana.</p>
          <Button onClick={() => navigate("/approval-queue")} className="w-full">Ver fila</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-base">PIX Gerados Hoje</CardTitle>
            <QrCode className="h-4 w-4 text-muted-foreground" />
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          <p className="text-3xl font-semibold tracking-tight">
            {pixTodayQuery.isLoading ? "..." : pixTodayQuery.data?.count ?? 0}
          </p>
          <p className="text-sm text-muted-foreground">
            Total emitido hoje:{" "}
            <span className="font-medium text-foreground">
              {formatCurrency(pixTodayQuery.data?.total ?? 0)}
            </span>
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-base">Taxa Conversao IA</CardTitle>
            <Bot className="h-4 w-4 text-muted-foreground" />
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-3xl font-semibold tracking-tight">
            {aiConversionQuery.isLoading ? "..." : `${aiConversionQuery.data?.percentage ?? 0}%`}
          </p>
          <Progress value={aiConversionQuery.data?.percentage ?? 0} className="h-2" />
          <p className="text-sm text-muted-foreground">
            {aiConversionQuery.data?.converted ?? 0} sessoes com acordo de{" "}
            {aiConversionQuery.data?.total ?? 0} totais.
          </p>
        </CardContent>
      </Card>

      {hasError && (
        <Card className="md:col-span-3 border-destructive/40">
          <CardContent className="flex items-center gap-2 py-4 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4" />
            Nao foi possivel carregar uma ou mais metricas.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
