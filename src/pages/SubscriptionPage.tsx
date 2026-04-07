import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { CreditCard, TrendingUp, Users, Briefcase, Upload, Zap } from "lucide-react";

const PLANS = [
  {
    name: "Starter",
    price: "R$ 299/mês",
    limits: { cases: 500, operators: 3, wallets: 5, imports: 10, ai: 100 },
    features: { api: false, portal: false, sla: false, commission: false },
  },
  {
    name: "Professional",
    price: "R$ 999/mês",
    limits: { cases: 5000, operators: 15, wallets: 25, imports: 50, ai: 1000 },
    features: { api: true, portal: true, sla: true, commission: true },
    recommended: true,
  },
  {
    name: "Enterprise",
    price: "Sob consulta",
    limits: { cases: null, operators: null, wallets: null, imports: null, ai: null },
    features: { api: true, portal: true, sla: true, commission: true },
  },
];

// Mock current usage
const MOCK_USAGE = {
  cases: 127,
  operators: 4,
  wallets: 3,
  imports: 2,
  ai: 45,
  plan: "Professional",
  period_end: "2026-04-27",
  status: "active" as const,
};

function UsageCard({ label, icon: Icon, current, limit }: { label: string; icon: any; current: number; limit: number | null }) {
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
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Plano e Assinatura</h1>
          <p className="text-muted-foreground">Gerencie seu plano e acompanhe o uso do sistema</p>
        </div>

        {/* Current Plan */}
        <Card className="border-primary">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard className="h-5 w-5" />
                  Plano {MOCK_USAGE.plan}
                </CardTitle>
                <CardDescription>
                  Renovação em {new Date(MOCK_USAGE.period_end).toLocaleDateString("pt-BR")}
                </CardDescription>
              </div>
              <Badge variant={MOCK_USAGE.status === "active" ? "default" : "destructive"}>
                {MOCK_USAGE.status === "active" ? "Ativo" : "Inativo"}
              </Badge>
            </div>
          </CardHeader>
        </Card>

        {/* Usage */}
        <div>
          <h2 className="text-lg font-semibold mb-3">Uso Atual</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <UsageCard label="Casos Ativos" icon={Briefcase} current={MOCK_USAGE.cases} limit={5000} />
            <UsageCard label="Operadores" icon={Users} current={MOCK_USAGE.operators} limit={15} />
            <UsageCard label="Carteiras" icon={Briefcase} current={MOCK_USAGE.wallets} limit={25} />
            <UsageCard label="Imports/mês" icon={Upload} current={MOCK_USAGE.imports} limit={50} />
            <UsageCard label="Sessões IA/mês" icon={Zap} current={MOCK_USAGE.ai} limit={1000} />
          </div>
        </div>

        {/* Plan Comparison */}
        <div>
          <h2 className="text-lg font-semibold mb-3">Comparativo de Planos</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {PLANS.map(plan => (
              <Card key={plan.name} className={plan.recommended ? "border-primary ring-1 ring-primary" : ""}>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between">
                    {plan.name}
                    {plan.recommended && <Badge>Recomendado</Badge>}
                  </CardTitle>
                  <CardDescription className="text-lg font-bold text-foreground">{plan.price}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  <p className="text-sm">Casos: <strong>{plan.limits.cases?.toLocaleString("pt-BR") || "Ilimitado"}</strong></p>
                  <p className="text-sm">Operadores: <strong>{plan.limits.operators || "Ilimitado"}</strong></p>
                  <p className="text-sm">Carteiras: <strong>{plan.limits.wallets || "Ilimitado"}</strong></p>
                  <p className="text-sm">Imports/mês: <strong>{plan.limits.imports || "Ilimitado"}</strong></p>
                  <p className="text-sm">Sessões IA/mês: <strong>{plan.limits.ai?.toLocaleString("pt-BR") || "Ilimitado"}</strong></p>
                  <div className="border-t pt-3 mt-3 space-y-1">
                    <p className="text-sm">{plan.features.api ? "✅" : "❌"} API REST</p>
                    <p className="text-sm">{plan.features.portal ? "✅" : "❌"} Portal do Devedor</p>
                    <p className="text-sm">{plan.features.sla ? "✅" : "❌"} Controle de SLA</p>
                    <p className="text-sm">{plan.features.commission ? "✅" : "❌"} Comissionamento</p>
                  </div>
                  {MOCK_USAGE.plan === plan.name ? (
                    <Button variant="outline" className="w-full mt-3" disabled>Plano atual</Button>
                  ) : (
                    <Button className="w-full mt-3" variant={plan.recommended ? "default" : "outline"}>
                      {plan.name === "Enterprise" ? "Falar com vendas" : "Fazer upgrade"}
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
