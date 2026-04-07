import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CreditCard, CheckCircle, Clock, AlertTriangle, RefreshCw, FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

interface Props {
  caseId: string;
  tenantId: string;
}

const STATUS_MAP: Record<string, { label: string; color: string; icon: typeof Clock }> = {
  pendente: { label: "Pendente", color: "bg-yellow-100 text-yellow-800", icon: Clock },
  pago: { label: "Pago", color: "bg-green-100 text-green-800", icon: CheckCircle },
  vencido: { label: "Vencido", color: "bg-red-100 text-red-800", icon: AlertTriangle },
  cancelado: { label: "Cancelado", color: "bg-gray-100 text-gray-800", icon: AlertTriangle },
};

function formatCurrency(v: number) {
  return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function CasePayments({ caseId, tenantId }: Props) {
  const { data: payments, isLoading } = useQuery({
    queryKey: ["case-payments", caseId],
    queryFn: async () => {
      const { data } = await supabase
        .from("asaas_payments" as any)
        .select("*")
        .eq("caso_id", caseId)
        .order("vencimento", { ascending: true });
      return (data || []) as any[];
    },
    enabled: !!caseId,
  });

  const handleResend = async (paymentId: string) => {
    try {
      await supabase.functions.invoke("send-payment-link", {
        body: { payment_id: paymentId, tenant_id: tenantId },
      });
      toast.success("Link reenviado com sucesso");
    } catch {
      toast.error("Erro ao reenviar link");
    }
  };

  if (isLoading) return <Skeleton className="h-48 w-full" />;

  const totalOriginal = payments?.reduce((s: number, p: any) => s + Number(p.valor), 0) || 0;
  const totalPago = payments?.filter((p: any) => p.status === "pago").reduce((s: number, p: any) => s + Number(p.valor), 0) || 0;
  const saldoRestante = totalOriginal - totalPago;
  const proxVencimento = payments?.find((p: any) => p.status === "pendente");

  return (
    <div className="space-y-4">
      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card><CardContent className="p-3 text-center">
          <p className="text-lg font-bold">{formatCurrency(totalOriginal)}</p>
          <p className="text-[10px] text-muted-foreground uppercase">Valor Acordado</p>
        </CardContent></Card>
        <Card><CardContent className="p-3 text-center">
          <p className="text-lg font-bold text-green-600">{formatCurrency(totalPago)}</p>
          <p className="text-[10px] text-muted-foreground uppercase">Total Pago</p>
        </CardContent></Card>
        <Card><CardContent className="p-3 text-center">
          <p className="text-lg font-bold text-orange-600">{formatCurrency(saldoRestante)}</p>
          <p className="text-[10px] text-muted-foreground uppercase">Saldo Restante</p>
        </CardContent></Card>
        <Card><CardContent className="p-3 text-center">
          <p className="text-lg font-bold">{proxVencimento ? new Date(proxVencimento.vencimento + "T12:00:00").toLocaleDateString("pt-BR") : "—"}</p>
          <p className="text-[10px] text-muted-foreground uppercase">Próx. Vencimento</p>
        </CardContent></Card>
      </div>

      {/* Payment Timeline */}
      {(!payments || payments.length === 0) ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">
          <CreditCard className="h-12 w-12 mx-auto mb-4 opacity-30" />
          Nenhum pagamento registrado
        </CardContent></Card>
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              <CreditCard className="h-4 w-4" /> Linha do Tempo de Pagamentos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {payments.map((p: any) => {
                const st = STATUS_MAP[p.status] || STATUS_MAP.pendente;
                const Icon = st.icon;
                return (
                  <div key={p.id} className="flex items-center gap-4 p-3 rounded-lg border">
                    <div className={`p-2 rounded-full ${st.color}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">
                          {p.total_parcelas === 1 ? "Pagamento à vista" : `Parcela ${p.numero_parcela}/${p.total_parcelas}`}
                        </span>
                        <Badge className={st.color}>{st.label}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Vencimento: {new Date(p.vencimento + "T12:00:00").toLocaleDateString("pt-BR")}
                        {p.pago_em && ` • Pago em: ${new Date(p.pago_em).toLocaleDateString("pt-BR")}`}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-sm">{formatCurrency(Number(p.valor))}</p>
                      <div className="flex gap-1 mt-1">
                        {p.status === "pendente" && (
                          <Button size="sm" variant="outline" className="h-6 text-[10px] px-2" onClick={() => handleResend(p.id)}>
                            <RefreshCw className="h-3 w-3 mr-1" /> Reenviar
                          </Button>
                        )}
                        {p.status === "pago" && p.link_pagamento && (
                          <Button size="sm" variant="outline" className="h-6 text-[10px] px-2" onClick={() => window.open(p.link_pagamento, "_blank")}>
                            <FileText className="h-3 w-3 mr-1" /> Comprovante
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
