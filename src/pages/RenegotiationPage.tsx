import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { LoadingState } from "@/components/ui/loading-state";
import { ArrowLeft, RefreshCw, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

type AgreementLite = {
  id: string;
  agreement_number: string;
  original_debt_value: number;
  agreed_total_value: number;
  total_installments: number;
  status: string;
  broken_at: string | null;
  case_id: string;
};

type InstallmentLite = {
  id: string;
  installment_number: number;
  value: number;
  paid_value: number | null;
  status: string;
};

type CaseLite = {
  id: string;
  debtor_id: string;
  total_debt: number | null;
  debtors: {
    name: string;
  } | null;
};

export default function RenegotiationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { tenantId } = useAuth();
  const [baseType, setBaseType] = useState<"residual" | "original" | "custom">("residual");
  const [customValue, setCustomValue] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["renegotiation-page", tenantId, id],
    enabled: !!tenantId && !!id,
    queryFn: async () => {
      const [caseRes, agreementsRes] = await Promise.all([
        supabase
          .from("collection_cases")
          .select("id, debtor_id, total_debt, debtors(name)")
          .eq("id", id!)
          .eq("tenant_id", tenantId!)
          .is("deleted_at", null)
          .single(),
        supabase
          .from("negotiation_agreements")
          .select("id, agreement_number, original_debt_value, agreed_total_value, total_installments, status, broken_at, case_id")
          .eq("case_id", id!)
          .eq("tenant_id", tenantId!)
          .eq("status", "broken")
          .is("deleted_at", null)
          .order("broken_at", { ascending: false }),
      ]);

      if (caseRes.error) throw caseRes.error;
      if (agreementsRes.error) throw agreementsRes.error;

      const agreement = (agreementsRes.data?.[0] ?? null) as AgreementLite | null;
      if (!agreement) {
        return {
          caseData: caseRes.data as unknown as CaseLite,
          agreement: null,
          installments: [] as InstallmentLite[],
        };
      }

      const installmentsRes = await supabase
        .from("neg_installments")
        .select("id, installment_number, value, paid_value, status")
        .eq("agreement_id", agreement.id)
        .order("installment_number", { ascending: true });

      if (installmentsRes.error) throw installmentsRes.error;

      return {
        caseData: caseRes.data as unknown as CaseLite,
        agreement,
        installments: (installmentsRes.data ?? []) as InstallmentLite[],
      };
    },
  });

  const computed = useMemo(() => {
    if (!data?.agreement) return null;

    const paidInstallments = data.installments.filter((installment) => installment.status === "paid");
    const unpaidInstallments = data.installments.filter(
      (installment) => installment.status !== "paid" && installment.status !== "cancelled",
    );

    const amountPaid = paidInstallments.reduce(
      (sum, installment) => sum + (installment.paid_value ?? installment.value),
      0,
    );
    const residual = unpaidInstallments.reduce((sum, installment) => sum + installment.value, 0);

    return {
      amountPaid,
      residual,
      installmentsPaid: paidInstallments.length,
      installmentsTotal: data.agreement.total_installments,
    };
  }, [data]);

  const handleInitiate = async () => {
    if (!data?.agreement) return;

    if (!reason.trim()) {
      toast.error("Justificativa obrigatória");
      return;
    }

    if (baseType === "custom" && (!customValue || Number(customValue) <= 0)) {
      toast.error("Informe um valor customizado válido");
      return;
    }

    setLoading(true);
    try {
      const { data: response, error: invokeError } = await supabase.functions.invoke("initiate-renegotiation", {
        body: {
          agreement_id: data.agreement.id,
          base_type: baseType,
          custom_value: baseType === "custom" ? Number(customValue) : null,
          reason,
        },
      });

      if (invokeError) throw invokeError;
      if (response?.error) throw new Error(response.error);

      toast.success("Renegociação iniciada com sucesso");
      navigate(`/cases/${id}/negotiation`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao iniciar renegociação");
    } finally {
      setLoading(false);
    }
  };

  const currency = (value: number) =>
    value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate(`/cases/${id}`)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Renegociação</h1>
            <p className="text-sm text-muted-foreground">
              Caso #{id} {data?.agreement ? `— Acordo ${data.agreement.agreement_number}` : ""}
            </p>
          </div>
        </div>

        {isLoading && <LoadingState rows={4} type="card" />}

        {isError && (
          <ErrorState
            message={error instanceof Error ? error.message : "Não foi possível carregar os dados da renegociação."}
            onRetry={() => refetch()}
          />
        )}

        {!isLoading && !isError && data && !data.agreement && (
          <EmptyState
            icon={RefreshCw}
            title="Nenhum acordo quebrado elegível"
            description="Este caso não possui acordo quebrado disponível para iniciar uma renegociação real neste momento."
          />
        )}

        {!isLoading && !isError && data && data.agreement && computed && (
          <>
            <Card className="border-l-4 border-l-amber-500">
              <CardContent className="p-4 flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-medium">
                    Acordo quebrado em {data.agreement.broken_at ? new Date(data.agreement.broken_at).toLocaleDateString("pt-BR") : "data não informada"}
                  </p>
                  <p className="text-muted-foreground mt-1">
                    {computed.installmentsPaid}/{computed.installmentsTotal} parcelas pagas.{" "}
                    {currency(computed.amountPaid)} recuperados de {currency(data.agreement.agreed_total_value)}.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Resumo Financeiro</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: "Valor Original", value: data.agreement.original_debt_value },
                    { label: "Valor Acordado", value: data.agreement.agreed_total_value },
                    { label: "Já Pago", value: computed.amountPaid },
                    { label: "Saldo Residual", value: computed.residual },
                  ].map((metric) => (
                    <div key={metric.label}>
                      <p className="text-xs text-muted-foreground">{metric.label}</p>
                      <p className="text-lg font-semibold font-mono">{currency(metric.value)}</p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Base para Renegociação</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {[
                    { type: "residual" as const, label: "Saldo Residual", value: computed.residual, desc: "Recomendado" },
                    { type: "original" as const, label: "Valor Original", value: data.agreement.original_debt_value, desc: "Recalcular" },
                    { type: "custom" as const, label: "Valor Customizado", value: null, desc: "Requer justificativa" },
                  ].map((option) => (
                    <button
                      key={option.type}
                      onClick={() => setBaseType(option.type)}
                      className={`p-4 rounded-lg border text-left transition-colors ${
                        baseType === option.type ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
                      }`}
                    >
                      <p className="text-sm font-medium">{option.label}</p>
                      {typeof option.value === "number" && (
                        <p className="text-lg font-semibold font-mono mt-1">{currency(option.value)}</p>
                      )}
                      <Badge variant="outline" className="text-2xs mt-2">
                        {option.desc}
                      </Badge>
                    </button>
                  ))}
                </div>

                {baseType === "custom" && (
                  <div>
                    <Label>Valor customizado</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0,00"
                      value={customValue}
                      onChange={(event) => setCustomValue(event.target.value)}
                    />
                  </div>
                )}

                <Card className="border-amber-200 bg-amber-50/60">
                  <CardContent className="p-4 text-sm text-amber-800">
                    Ao confirmar, o sistema usará a Edge Function real de renegociação para reabrir a trilha e marcar parcelas pendentes do acordo quebrado como renegociadas.
                  </CardContent>
                </Card>

                <div>
                  <Label>Justificativa para renegociação *</Label>
                  <Textarea
                    placeholder="Descreva o motivo da renegociação..."
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    rows={3}
                  />
                </div>

                <div className="flex justify-end gap-3 pt-4 border-t">
                  <Button variant="outline" onClick={() => navigate(`/cases/${id}`)}>
                    Cancelar
                  </Button>
                  <Button onClick={handleInitiate} disabled={loading} className="gap-1.5">
                    <RefreshCw className="h-4 w-4" />
                    {loading ? "Processando..." : "Iniciar Renegociação"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppLayout>
  );
}
