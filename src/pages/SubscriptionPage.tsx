import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { CreditCard, TrendingUp, Users, Briefcase, Upload, Zap, AlertTriangle } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

function formatPrice(value: number | null) {
  if (value == null) return "Sob consulta";
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) + "/mês";
}

function UsageCard({
  label,
  icon: Icon,
  current,
  limit,
}: {
  label: string;
  icon: any;
  current: number;
  limit: number | null;
}) {
  const percent = limit ? Math.min((current / limit) * 100, 100) : 0;
  const isNearLimit = limit ? percent >= 80 : false;

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center gap-3 mb-3">
          <Icon className="h-5 w-5 text-muted-foreground" />
          <span className="text-sm font-medium">{label}</span>
        </div>
        <div className="flex items-baseline gap-1 mb-2">
          <span className="text-2xl font-bold">{current.toLocaleString("pt-BR")}</span>
          <span className="text-sm text-muted-foreground">/ {limit ? limit.toLocaleString("pt-BR") : "∞"}</span>
        </div>
        {limit && (
          <Progress
            value={percent}
            className={`h-2 ${isNearLimit ? "[&>div]:bg-destructive" : ""}`}
          />
        )}
      </CardContent>
    </Card>
  );
}

export default function SubscriptionPage() {
  const { tenantId } = useAuth();

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["subscription-page", tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      if (!tenantId) throw new Error("Tenant não identificado");

      const [subscriptionRes, plansRes, usageRes] = await Promise.all([
        supabase
          .from("company_subscriptions")
          .select("id, status, current_period_end, plan_id")
          .eq("company_id", tenantId)
          .maybeSingle(),
        supabase
          .from("saas_plans")
          .select("*")
          .eq("active", true)
          .order("price_monthly", { ascending: true }),
        supabase
          .from("usage_metrics")
          .select("*")
          .eq("company_id", tenantId)
          .order("metric_date", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (subscriptionRes.error) throw subscriptionRes.error;
      if (plansRes.error) throw plansRes.error;
      if (usageRes.error) throw usageRes.error;

      const plans = plansRes.data ?? [];
      const subscription = subscriptionRes.data;
      const usage = usageRes.data;
      const currentPlan = subscription ? plans.find((plan) => plan.id === subscription.plan_id) ?? null : null;

      return { plans, subscription, usage, currentPlan };
    },
  });

  if (isLoading) {
    return (
      <AppLayout>
        <div className="space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Plano e Assinatura</h1>
            <p className="text-muted-foreground">Carregando dados da assinatura...</p>
          </div>
        </div>
      </AppLayout>
    );
  }

  if (isError) {
    return (
      <AppLayout>
        <Card>
          <CardContent className="py-10 flex flex-col items-center gap-3 text-center text-destructive">
            <AlertTriangle className="h-6 w-6" />
            <p className="font-medium">Erro ao carregar assinatura</p>
            <p className="text-sm text-muted-foreground">{error instanceof Error ? error.message : "Falha inesperada"}</p>
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  const plans = data?.plans ?? [];
  const usage = data?.usage;
  const currentPlan = data?.currentPlan;
  const subscription = data?.subscription;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Plano e Assinatura</h1>
          <p className="text-muted-foreground">Gerencie seu plano e acompanhe o uso do sistema</p>
        </div>

        <Card className="border-primary">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard className="h-5 w-5" />
                  Plano {currentPlan?.name ?? "Não configurado"}
                </CardTitle>
                <CardDescription>
                  {subscription?.current_period_end
                    ? `Renovação em ${new Date(subscription.current_period_end).toLocaleDateString("pt-BR")}`
                    : "Sem período ativo configurado"}
                </CardDescription>
              </div>
              <Badge variant={subscription?.status === "active" || subscription?.status === "trialing" ? "default" : "destructive"}>
                {subscription?.status === "active"
                  ? "Ativo"
                  : subscription?.status === "trialing"
                    ? "Trial"
                    : subscription?.status ?? "Sem assinatura"}
              </Badge>
            </div>
          </CardHeader>
        </Card>

        <div>
          <h2 className="text-lg font-semibold mb-3">Uso Atual</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <UsageCard label="Casos Ativos" icon={Briefcase} current={usage?.active_cases_count ?? 0} limit={currentPlan?.max_active_cases ?? null} />
            <UsageCard label="Operadores" icon={Users} current={usage?.operators_count ?? 0} limit={currentPlan?.max_operators ?? null} />
            <UsageCard label="Carteiras" icon={Briefcase} current={usage?.wallets_count ?? 0} limit={currentPlan?.max_wallets ?? null} />
            <UsageCard label="Imports/mês" icon={Upload} current={usage?.imports_this_month ?? 0} limit={currentPlan?.max_imports_per_month ?? null} />
            <UsageCard label="Sessões IA/mês" icon={Zap} current={usage?.ai_sessions_this_month ?? 0} limit={currentPlan?.ai_sessions_per_month ?? null} />
          </div>
        </div>

        <div>
          <h2 className="text-lg font-semibold mb-3">Comparativo de Planos</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plans.map((plan) => {
              const isCurrent = currentPlan?.id === plan.id;
              return (
                <Card key={plan.id} className={isCurrent ? "border-primary ring-1 ring-primary" : ""}>
                  <CardHeader>
                    <CardTitle className="flex items-center justify-between">
                      {plan.name}
                      {isCurrent && <Badge>Plano atual</Badge>}
                    </CardTitle>
                    <CardDescription className="text-lg font-bold text-foreground">{formatPrice(plan.price_monthly)}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <p className="text-sm">Casos: <strong>{plan.max_active_cases?.toLocaleString("pt-BR") || "Ilimitado"}</strong></p>
                    <p className="text-sm">Operadores: <strong>{plan.max_operators || "Ilimitado"}</strong></p>
                    <p className="text-sm">Carteiras: <strong>{plan.max_wallets || "Ilimitado"}</strong></p>
                    <p className="text-sm">Imports/mês: <strong>{plan.max_imports_per_month || "Ilimitado"}</strong></p>
                    <p className="text-sm">Sessões IA/mês: <strong>{plan.ai_sessions_per_month?.toLocaleString("pt-BR") || "Ilimitado"}</strong></p>
                    <div className="border-t pt-3 mt-3 space-y-1">
                      <p className="text-sm">{plan.api_access ? "✅" : "❌"} API REST</p>
                      <p className="text-sm">{plan.portal_self_service ? "✅" : "❌"} Portal do Devedor</p>
                      <p className="text-sm">{plan.sla_module ? "✅" : "❌"} Controle de SLA</p>
                      <p className="text-sm">{plan.commission_module ? "✅" : "❌"} Comissionamento</p>
                    </div>
                    <Button className="w-full mt-3" variant={isCurrent ? "outline" : "default"} disabled={isCurrent}>
                      {isCurrent ? "Plano atual" : plan.name === "Enterprise" ? "Falar com vendas" : "Solicitar upgrade"}
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        {!subscription && (
          <Card>
            <CardContent className="py-8 text-center text-muted-foreground">
              Nenhuma assinatura encontrada para este tenant.
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
