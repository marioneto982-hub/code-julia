import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BarChart3, Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const REPORTS = [
  { type: "portfolio_position", name: "Posição da Carteira", desc: "Casos ativos com valores, estágio, score e responsável", format: "Excel", category: "Gerencial", icon: FileSpreadsheet },
  { type: "period_production", name: "Produção do Período", desc: "Contatos, acordos e valor recuperado por período", format: "Excel + PDF", category: "Operacional", icon: BarChart3 },
  { type: "exceptional_agreements", name: "Acordos Excepcionais", desc: "Propostas excepcionais com aprovador e desconto vs política", format: "PDF", category: "Compliance", icon: FileText },
  { type: "aging_analysis", name: "Aging da Carteira", desc: "Distribuição de dívidas por faixa de atraso", format: "Excel + PDF", category: "Gerencial", icon: BarChart3 },
  { type: "approval_audit", name: "Auditoria de Aprovações", desc: "Aprovações com decisão, justificativa e impacto", format: "PDF", category: "Compliance", icon: FileText },
  { type: "contestation_cases", name: "Casos em Contestação", desc: "Lista para jurídico com histórico e risco", format: "Excel", category: "Jurídico", icon: FileSpreadsheet },
];

const CATEGORY_COLORS: Record<string, string> = {
  Gerencial: "bg-blue-50 text-blue-700 border-blue-200",
  Operacional: "bg-green-50 text-green-700 border-green-200",
  Compliance: "bg-purple-50 text-purple-700 border-purple-200",
  Jurídico: "bg-amber-50 text-amber-700 border-amber-200",
};

export default function EnhancedReportsPage() {
  const [generating, setGenerating] = useState<string | null>(null);

  const handleGenerate = async (reportType: string) => {
    setGenerating(reportType);
    try {
      const { data, error } = await supabase.functions.invoke("generate-report", {
        body: { report_type: reportType, parameters: {} },
      });
      if (error) throw error;
      toast.success(`Relatório gerado com ${data.record_count} registros`);
      // Download the data as JSON
      const blob = new Blob([JSON.stringify(data.data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${reportType}_${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast.error(err.message || "Erro ao gerar relatório");
    } finally {
      setGenerating(null);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Relatórios & Analytics</h1>
          <p className="text-sm text-muted-foreground mt-1">Relatórios estruturados exportáveis para compliance e gestão</p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {REPORTS.map(r => {
            const Icon = r.icon;
            return (
              <Card key={r.type} className="hover:shadow-md transition-shadow group">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-start justify-between">
                    <Icon className="h-5 w-5 text-muted-foreground" />
                    <Badge variant="outline" className={`text-2xs ${CATEGORY_COLORS[r.category] || ""}`}>
                      {r.category}
                    </Badge>
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm">{r.name}</h3>
                    <p className="text-xs text-muted-foreground mt-1">{r.desc}</p>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-2xs text-muted-foreground">{r.format}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => handleGenerate(r.type)}
                      disabled={generating === r.type}
                    >
                      {generating === r.type ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Download className="h-3.5 w-3.5" />
                      )}
                      {generating === r.type ? "Gerando..." : "Exportar"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </AppLayout>
  );
}
