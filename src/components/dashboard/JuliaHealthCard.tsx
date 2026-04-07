import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useErrorStats, getErrorLabel } from "@/hooks/useConversationErrors";
import { Skeleton } from "@/components/ui/skeleton";
import { Bot, AlertTriangle, CheckCircle2, Clock } from "lucide-react";
import { useNavigate } from "react-router-dom";

export function JuliaHealthCard() {
  const { data: stats, isLoading } = useErrorStats();
  const navigate = useNavigate();

  if (isLoading) {
    return (
      <Card className="metric-card">
        <CardHeader className="pb-2 px-5 pt-5">
          <CardTitle className="text-md font-medium flex items-center gap-2">
            <Bot className="h-4 w-4" /> Saúde da Julia
          </CardTitle>
        </CardHeader>
        <CardContent className="px-5 pb-5">
          <Skeleton className="h-20 w-full" />
        </CardContent>
      </Card>
    );
  }

  const errorRate = stats?.total || 0; // We'd need total messages to calculate %, for now show count
  const topError = stats?.topError || 'N/A';
  const autoRate = stats?.rate || 100;
  const pendingReview = stats?.requer_humano || 0;

  // Health indicator: green if <5 errors, yellow 5-15, red >15
  const healthColor = errorRate < 5
    ? 'text-[hsl(var(--color-success-700))]'
    : errorRate < 15
      ? 'text-[hsl(var(--color-warning-700))]'
      : 'text-destructive';

  const healthBg = errorRate < 5
    ? 'bg-[hsl(var(--color-success-100))]'
    : errorRate < 15
      ? 'bg-[hsl(var(--color-warning-100))]'
      : 'bg-destructive/10';

  return (
    <Card className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => navigate('/errors')}>
      <CardHeader className="pb-2 px-5 pt-5">
        <CardTitle className="text-md font-medium flex items-center gap-2">
          <Bot className="h-4 w-4" /> Saúde da Julia
        </CardTitle>
      </CardHeader>
      <CardContent className="px-5 pb-5">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <p className="text-2xs text-muted-foreground mb-1">Erros Hoje</p>
            <div className="flex items-center gap-2">
              <span className={`text-xl font-semibold ${healthColor}`}>{errorRate}</span>
              <div className={`h-2 w-2 rounded-full ${errorRate < 5 ? 'bg-[hsl(var(--color-success-500))]' : errorRate < 15 ? 'bg-[hsl(var(--color-warning-500))]' : 'bg-destructive'}`} />
            </div>
          </div>
          <div>
            <p className="text-2xs text-muted-foreground mb-1">Erro Mais Frequente</p>
            <p className="text-sm font-medium">{getErrorLabel(topError)}</p>
          </div>
          <div>
            <p className="text-2xs text-muted-foreground mb-1">Taxa Autocorreção</p>
            <p className={`text-xl font-semibold ${autoRate >= 85 ? 'text-[hsl(var(--color-success-700))]' : autoRate >= 50 ? 'text-[hsl(var(--color-warning-700))]' : 'text-destructive'}`}>
              {autoRate.toFixed(0)}%
            </p>
          </div>
          <div>
            <p className="text-2xs text-muted-foreground mb-1">Pendentes Revisão</p>
            <p className={`text-xl font-semibold ${pendingReview > 0 ? 'text-destructive' : 'text-[hsl(var(--color-success-700))]'}`}>
              {pendingReview}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
