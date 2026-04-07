import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle, AlertTriangle, XCircle, Clock, FileText } from "lucide-react";

function formatCurrency(v: number) {
  return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

const statusConfig: Record<string, { label: string; cls: string; icon: typeof Clock }> = {
  gerando:              { label: 'Gerando',    cls: 'status-neutral',  icon: Clock },
  aguardando_revisao:   { label: 'Revisão',    cls: 'status-neutral',  icon: Clock },
  aprovado:             { label: 'Aprovado',   cls: 'status-info',     icon: CheckCircle },
  enviado_assinatura:   { label: 'Enviado',    cls: 'status-warning',  icon: FileText },
  assinado:             { label: 'Assinado',   cls: 'status-success',  icon: CheckCircle },
  recusado:             { label: 'Recusado',   cls: 'status-danger',   icon: XCircle },
  cancelado:            { label: 'Cancelado',  cls: 'status-neutral',  icon: AlertTriangle },
};

interface AgreementRow {
  id: string;
  status: string;
  dados_preenchidos: Record<string, any> | null;
  criado_em: string;
  debtors: { name: string } | null;
  asaas_payments: Array<{ status: string; valor: number; vencimento: string }>;
}

function useAgreements() {
  return useQuery({
    queryKey: ["signed_agreements"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("signed_agreements")
        .select("id, status, dados_preenchidos, criado_em, debtors:devedor_id(name), asaas_payments:asaas_payments!acordo_id(status, valor, vencimento)")
        .order("criado_em", { ascending: false });
      if (error) throw error;
      return (data || []) as unknown as AgreementRow[];
    },
  });
}

export default function AgreementsPage() {
  const { data: agreements = [], isLoading, isError, error } = useAgreements();

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Acordos</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {isLoading ? "Carregando..." : `${agreements.length} acordo(s) registrado(s)`}
          </p>
        </div>

        {isLoading && (
          <div className="grid gap-4">
            {[1, 2, 3].map(i => (
              <Card key={i}><CardContent className="p-5"><Skeleton className="h-16 w-full" /></CardContent></Card>
            ))}
          </div>
        )}

        {!isLoading && isError && (
          <Card>
            <CardContent className="p-8 text-center text-destructive flex flex-col items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              <span>{(error as Error)?.message || "Erro ao carregar acordos."}</span>
            </CardContent>
          </Card>
        )}

        {!isLoading && !isError && agreements.length === 0 && (
          <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum acordo firmado ainda.</CardContent></Card>
        )}

        {!isLoading && !isError && <div className="grid gap-4">
          {agreements.map((a) => {
            const sc = statusConfig[a.status] || statusConfig.gerando;
            const Icon = sc.icon;
            const payments = a.asaas_payments || [];
            const totalAmount = payments.reduce((s, p) => s + (p.valor || 0), 0)
              || parseFloat(a.dados_preenchidos?.VALOR_ACORDADO || "0");
            const totalInstallments = payments.length || parseInt(a.dados_preenchidos?.NUMERO_PARCELAS || "0");
            const paidInstallments = payments.filter(p => p.status === "pago").length;
            const progress = totalInstallments > 0 ? (paidInstallments / totalInstallments) * 100 : 0;
            const nextPayment = payments
              .filter(p => p.status === "pendente")
              .sort((x, y) => x.vencimento.localeCompare(y.vencimento))[0];
            const debtorName = (a.debtors as any)?.name || "Devedor";

            return (
              <Card key={a.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-5">
                  <div className="flex items-start justify-between">
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-sm">{debtorName}</h3>
                        <span className={`status-badge ${sc.cls}`}><Icon className="h-3 w-3" /> {sc.label}</span>
                      </div>
                      <div className="grid grid-cols-4 gap-6">
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Valor Total</p>
                          <p className="text-sm font-bold">{formatCurrency(totalAmount)}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Parcelas</p>
                          <p className="text-sm font-medium">{paidInstallments}/{totalInstallments || "—"}</p>
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Próximo Vencimento</p>
                          <p className="text-sm">
                            {nextPayment ? new Date(nextPayment.vencimento).toLocaleDateString('pt-BR') : "—"}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Progresso</p>
                          <div className="flex items-center gap-2 mt-1">
                            <div className="h-2 flex-1 bg-muted rounded-full">
                              <div className="h-full bg-status-success rounded-full" style={{ width: `${progress}%` }} />
                            </div>
                            <span className="text-xs text-muted-foreground">{Math.round(progress)}%</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>}
      </div>
    </AppLayout>
  );
}
