/**
 * DashboardKpiCards
 *
 * Three operational KPI cards extracted from Dashboard.tsx so they can be
 * reused and tested independently:
 *   1. Acordos Pendentes de Aprovação  (signed_agreements where status='aguardando_revisao')
 *   2. PIX Gerados Hoje                (asaas_payments created today)
 *   3. Taxa de Conversão IA            (acordos fechados / conversas iniciadas)
 */

import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { QrCode, Percent } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

// ─── Hooks ────────────────────────────────────────────────────────────────────

function usePendingApprovals(tenantId: string | null) {
  return useQuery<number>({
    queryKey: ["pending-approvals-count", tenantId],
    queryFn: async () => {
      const { count } = await supabase
        .from("signed_agreements")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!)
        .eq("status", "aguardando_revisao");
      return count ?? 0;
    },
    enabled: !!tenantId,
    refetchInterval: 30_000,
  });
}

function usePixToday(tenantId: string | null) {
  return useQuery<number>({
    queryKey: ["pix-today-count", tenantId],
    queryFn: async () => {
      const today = new Date().toISOString().slice(0, 10);
      const { count } = await supabase
        .from("asaas_payments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!)
        .gte("criado_em", `${today}T00:00:00`)
        .lte("criado_em", `${today}T23:59:59`);
      return count ?? 0;
    },
    enabled: !!tenantId,
    refetchInterval: 60_000,
  });
}

function useAiConversionRate(tenantId: string | null) {
  return useQuery<number | null>({
    queryKey: ["ai-conversion-rate", tenantId],
    queryFn: async () => {
      const [{ count: totalConvs }, { count: closedAgreements }] = await Promise.all([
        supabase
          .from("ai_sessions")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId!),
        supabase
          .from("signed_agreements")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId!)
          .in("status", ["assinado", "enviado_assinatura", "aguardando_revisao"]),
      ]);
      if (!totalConvs || totalConvs === 0) return null;
      return Math.round(((closedAgreements ?? 0) / totalConvs) * 100);
    },
    enabled: !!tenantId,
    refetchInterval: 300_000,
  });
}

// ─── Component ────────────────────────────────────────────────────────────────

export function DashboardKpiCards() {
  const navigate = useNavigate();
  const { tenantId } = useAuth();

  const { data: pendingApprovalCount = 0 } = usePendingApprovals(tenantId ?? null);
  const { data: pixTodayCount = 0 }        = usePixToday(tenantId ?? null);
  const { data: aiConversionRate = null }  = useAiConversionRate(tenantId ?? null);

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      {/* ── 1. Acordos Pendentes de Aprovação ── */}
      <Card
        className={`metric-card cursor-pointer ${pendingApprovalCount > 0 ? "border-destructive/40" : ""}`}
        onClick={() => navigate("/approval-queue")}
      >
        <CardContent className="p-0">
          <div className="flex items-center justify-between mb-2">
            <p className="section-label">Acordos Pendentes</p>
            {pendingApprovalCount > 0 && (
              <Badge className="bg-destructive text-destructive-foreground text-xs px-1.5">
                {pendingApprovalCount}
              </Badge>
            )}
          </div>
          <p className={`text-2xl font-semibold tracking-tight ${pendingApprovalCount > 0 ? "text-destructive" : ""}`}>
            {pendingApprovalCount}
          </p>
          <Button
            size="sm"
            variant="link"
            className="h-auto p-0 mt-1 text-xs text-muted-foreground hover:text-primary"
            onClick={(e) => { e.stopPropagation(); navigate("/approval-queue"); }}
          >
            Ver acordos pendentes →
          </Button>
        </CardContent>
      </Card>

      {/* ── 2. PIX Gerados Hoje ── */}
      <Card
        className="metric-card cursor-pointer"
        onClick={() => navigate("/auto-billing")}
      >
        <CardContent className="p-0">
          <div className="flex items-center justify-between mb-2">
            <p className="section-label">Cobrança Automática</p>
            <QrCode className="h-4 w-4 text-muted-foreground" />
          </div>
          <p className="text-2xl font-semibold tracking-tight">{pixTodayCount}</p>
          <p className="text-sm text-muted-foreground mt-1">PIX gerados hoje</p>
        </CardContent>
      </Card>

      {/* ── 3. Taxa de Conversão IA ── */}
      <Card className="metric-card">
        <CardContent className="p-0">
          <div className="flex items-center justify-between mb-2">
            <p className="section-label">Taxa de Conversão IA</p>
            <Percent className="h-4 w-4 text-muted-foreground" />
          </div>
          {aiConversionRate === null ? (
            <p className="text-lg text-muted-foreground">Sem dados</p>
          ) : (
            <p
              className={`text-2xl font-semibold tracking-tight ${
                aiConversionRate >= 10
                  ? "text-[hsl(var(--color-success-700))]"
                  : aiConversionRate >= 5
                  ? "text-[hsl(var(--status-warning))]"
                  : "text-destructive"
              }`}
            >
              {aiConversionRate}%
            </p>
          )}
          <p className="text-sm text-muted-foreground mt-1">Acordos / conversas iniciadas</p>
        </CardContent>
      </Card>
    </div>
  );
}
