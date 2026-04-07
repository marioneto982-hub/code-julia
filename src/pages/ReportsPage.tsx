import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { BarChart3, TrendingUp, Download } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ReportsPage() {
  const reports = [
    { name: 'Recuperação por Carteira', desc: 'R$ recuperado vs. R$ total por carteira', type: 'Gerencial' },
    { name: 'Performance por Operador', desc: 'Acordos, contatos e taxa de conversão por operador', type: 'Operacional' },
    { name: 'Funil de Cobrança', desc: 'Progresso dos casos pela régua de cobrança', type: 'Operacional' },
    { name: 'Aging da Carteira', desc: 'Distribuição de dívidas por faixa de atraso', type: 'Gerencial' },
    { name: 'Eficiência da IA', desc: 'Taxa de resolução, escalações e tempo médio', type: 'Analítico' },
    { name: 'Comparativo Mensal', desc: 'Evolução de indicadores mês a mês', type: 'Gerencial' },
  ];
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Relatórios & Analytics</h1>
          <p className="text-sm text-muted-foreground mt-1">Análises consolidadas da operação</p>
        </div>
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {reports.map((r) => (
            <Card key={r.name} className="hover:shadow-md transition-shadow cursor-pointer group">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <BarChart3 className="h-5 w-5 text-muted-foreground" />
                  <span className="status-badge status-info">{r.type}</span>
                </div>
                <div>
                  <h3 className="font-semibold text-sm">{r.name}</h3>
                  <p className="text-xs text-muted-foreground mt-1">{r.desc}</p>
                </div>
                <Button variant="outline" size="sm" className="gap-1.5 w-full opacity-0 group-hover:opacity-100 transition-opacity">
                  <Download className="h-3.5 w-3.5" /> Exportar
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </AppLayout>
  );
}
