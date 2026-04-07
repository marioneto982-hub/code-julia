/**
 * OnboardingPage — Painel de checklist de onboarding de novo cliente
 *
 * Rota: /onboarding (sem entrada no menu)
 * Cada etapa é verificada em tempo real via Supabase.
 */

import { useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  CheckCircle2, Circle, ArrowRight, Building2,
  Upload, Briefcase, FileSignature, RefreshCw,
  PartyPopper, AlertTriangle,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface StepStatus {
  done: boolean;
  count?: number;
  loading: boolean;
}

// ─── Individual step queries ──────────────────────────────────────────────────

function useTableAccessible(tenantId: string | null): StepStatus {
  const { data, isLoading } = useQuery({
    queryKey: ["onboarding_table_check", tenantId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("client_portfolios")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!tenantId,
  });
  return { done: !isLoading && data !== undefined, count: data ?? 0, loading: isLoading };
}

function usePortfolioCreated(tenantId: string | null): StepStatus {
  const { data, isLoading } = useQuery({
    queryKey: ["onboarding_portfolio_count", tenantId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("client_portfolios")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!tenantId,
  });
  return { done: (data ?? 0) > 0, count: data ?? 0, loading: isLoading };
}

function useFirstImport(tenantId: string | null): StepStatus {
  const { data, isLoading } = useQuery({
    queryKey: ["onboarding_import_count", tenantId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("import_batches")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!tenantId,
  });
  return { done: (data ?? 0) > 0, count: data ?? 0, loading: isLoading };
}

function useFirstCase(tenantId: string | null): StepStatus {
  const { data, isLoading } = useQuery({
    queryKey: ["onboarding_case_count", tenantId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("collection_cases")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!)
        .is("deleted_at", null);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!tenantId,
  });
  return { done: (data ?? 0) > 0, count: data ?? 0, loading: isLoading };
}

function useFirstAgreement(tenantId: string | null): StepStatus {
  const { data, isLoading } = useQuery({
    queryKey: ["onboarding_agreement_count", tenantId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("signed_agreements")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!tenantId,
  });
  return { done: (data ?? 0) > 0, count: data ?? 0, loading: isLoading };
}

// ─── Step Card ────────────────────────────────────────────────────────────────

interface StepCardProps {
  step: number;
  title: string;
  description: string;
  hint: string;
  status: StepStatus;
  ctaLabel?: string;
  ctaPath?: string;
  icon: React.ElementType;
}

function StepCard({ step, title, description, hint, status, ctaLabel, ctaPath, icon: Icon }: StepCardProps) {
  const navigate = useNavigate();

  return (
    <Card className={`transition-all ${status.done ? "border-green-500/40 bg-green-50/30 dark:bg-green-950/10" : ""}`}>
      <CardContent className="p-5">
        <div className="flex items-start gap-4">
          {/* Step indicator */}
          <div className="shrink-0 mt-0.5">
            {status.loading ? (
              <Skeleton className="h-7 w-7 rounded-full" />
            ) : status.done ? (
              <CheckCircle2 className="h-7 w-7 text-green-500" />
            ) : (
              <Circle className="h-7 w-7 text-muted-foreground/40" />
            )}
          </div>

          {/* Content */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">
                Etapa {step}
              </span>
              {!status.loading && status.done && (
                <Badge variant="default" className="text-[10px] gap-1 py-0 bg-green-500 hover:bg-green-500">
                  <CheckCircle2 className="h-2.5 w-2.5" />
                  Concluída
                </Badge>
              )}
              {!status.loading && !status.done && (
                <Badge variant="outline" className="text-[10px] py-0">
                  Pendente
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-2 mb-1">
              <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
              <h3 className="font-semibold text-sm">{title}</h3>
            </div>

            <p className="text-xs text-muted-foreground mb-2">{description}</p>

            {/* Count badge */}
            {!status.loading && status.count !== undefined && status.count > 0 && (
              <p className="text-xs text-green-600 dark:text-green-400 font-medium mb-2">
                {status.count} registro{status.count !== 1 ? "s" : ""} encontrado{status.count !== 1 ? "s" : ""}
              </p>
            )}

            {/* Hint when pending */}
            {!status.loading && !status.done && (
              <p className="text-xs text-amber-600 dark:text-amber-400 italic mb-2">{hint}</p>
            )}

            {/* CTA button */}
            {ctaLabel && ctaPath && !status.done && !status.loading && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 h-7 text-xs mt-1"
                onClick={() => navigate(ctaPath)}
              >
                {ctaLabel}
                <ArrowRight className="h-3 w-3" />
              </Button>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Progress bar ─────────────────────────────────────────────────────────────

function ProgressBar({ completed, total }: { completed: number; total: number }) {
  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{completed} de {total} etapas concluídas</span>
        <span className="font-medium">{pct}%</span>
      </div>
      <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
        <div
          className="h-full rounded-full bg-green-500 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function OnboardingPage() {
  const { tenantId } = useAuth();

  const tableCheck   = useTableAccessible(tenantId ?? null);
  const portfolio    = usePortfolioCreated(tenantId ?? null);
  const importBatch  = useFirstImport(tenantId ?? null);
  const firstCase    = useFirstCase(tenantId ?? null);
  const firstAgreement = useFirstAgreement(tenantId ?? null);

  const steps = [tableCheck, portfolio, importBatch, firstCase, firstAgreement];
  const isLoading = steps.some(s => s.loading);
  const completedCount = steps.filter(s => s.done).length;
  const allDone = completedCount === steps.length;

  return (
    <AppLayout>
      <div className="max-w-2xl mx-auto space-y-6">
        {/* ── Header ── */}
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            {allDone ? (
              <PartyPopper className="h-6 w-6 text-green-500" />
            ) : (
              <AlertTriangle className="h-6 w-6 text-amber-500" />
            )}
            Checklist de Onboarding
          </h1>
          <p className="text-sm text-muted-foreground">
            Acompanhe a configuração inicial da sua conta RecuperaCRM.
          </p>
        </div>

        {/* ── Progress ── */}
        <Card>
          <CardContent className="p-5">
            {isLoading ? (
              <Skeleton className="h-8 w-full" />
            ) : (
              <ProgressBar completed={completedCount} total={steps.length} />
            )}
            {allDone && !isLoading && (
              <p className="text-sm text-green-600 dark:text-green-400 font-medium mt-3 flex items-center gap-1.5">
                <PartyPopper className="h-4 w-4" />
                Tudo pronto! Sua conta está totalmente configurada.
              </p>
            )}
          </CardContent>
        </Card>

        {/* ── Steps ── */}
        <div className="space-y-3">
          <StepCard
            step={1}
            title="Estrutura do banco de dados"
            description="Verifica se a tabela client_portfolios está acessível para o seu tenant."
            hint="Execute a migration supabase/migrations/20260330130000_create_client_portfolios.sql no painel do Supabase."
            status={tableCheck}
            icon={AlertTriangle}
          />

          <StepCard
            step={2}
            title="Carteira criada"
            description="Pelo menos uma carteira de cliente deve estar cadastrada."
            hint="Crie a primeira carteira para começar a organizar os devedores."
            status={portfolio}
            ctaLabel="Criar carteira"
            ctaPath="/portfolios"
            icon={Building2}
          />

          <StepCard
            step={3}
            title="Primeiro import realizado"
            description="Um arquivo de parcelas foi importado com sucesso."
            hint="Use o wizard de importação para carregar a planilha de parcelas do cliente."
            status={importBatch}
            ctaLabel="Importar parcelas"
            ctaPath="/import/parcelas"
            icon={Upload}
          />

          <StepCard
            step={4}
            title="Primeiro caso gerado"
            description="Pelo menos um caso de cobrança foi criado a partir do import."
            hint="Os casos são criados automaticamente após um import bem-sucedido."
            status={firstCase}
            ctaLabel="Ver casos"
            ctaPath="/cases"
            icon={Briefcase}
          />

          <StepCard
            step={5}
            title="Primeiro acordo gerado"
            description="Um acordo/confissão de dívida foi gerado para um devedor."
            hint="Acesse um caso ativo e utilize a opção de gerar acordo."
            status={firstAgreement}
            ctaLabel="Ver acordos"
            ctaPath="/agreements"
            icon={FileSignature}
          />
        </div>

        {/* ── Refresh hint ── */}
        <p className="text-xs text-muted-foreground text-center flex items-center justify-center gap-1">
          <RefreshCw className="h-3 w-3" />
          Os dados são atualizados automaticamente a cada 30 segundos.
        </p>
      </div>
    </AppLayout>
  );
}
