import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { QrCode, AlertTriangle, CheckCircle2, Loader2, RefreshCw, Clock, BadgeCheck } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/hooks/useDashboardMetrics";

// ─── Types ─────────────────────────────────────────────────

interface SignedAgreementWithPayment {
  id: string;
  caso_id: string;
  devedor_id: string;
  dados_preenchidos: Record<string, unknown> | null;
  assinado_em: string | null;
  status: string;
  collection_cases: {
    debtor_name: string;
    total_debt_value: number;
  } | null;
}

interface AsaasPayment {
  id: string;
  acordo_id: string;
  valor: number;
  vencimento: string;
  tipo: string;
  numero_parcela: number | null;
  total_parcelas: number | null;
  status: string;
  pix_copia_cola: string | null;
  pix_qr_code_url: string | null;
  link_pagamento: string | null;
  criado_em: string;
}

// ─── Fetch signed agreements without payments ───────────────

async function fetchAgreementsNeedingPayment(tenantId: string): Promise<SignedAgreementWithPayment[]> {
  // Get all signed agreements
  const { data: agreements, error: agErr } = await supabase
    .from("signed_agreements")
    .select(`
      id, caso_id, devedor_id, dados_preenchidos, assinado_em, status,
      collection_cases(debtor_name, total_debt_value)
    `)
    .eq("tenant_id", tenantId)
    .eq("status", "assinado")
    .order("assinado_em", { ascending: false });

  if (agErr) throw new Error(agErr.message);
  if (!agreements || agreements.length === 0) return [];

  // Get ids of agreements that already have payments
  const agreementIds = agreements.map((a) => a.id);
  const { data: existingPayments } = await supabase
    .from("asaas_payments")
    .select("acordo_id")
    .in("acordo_id", agreementIds)
    .eq("tenant_id", tenantId);

  const paidIds = new Set((existingPayments ?? []).map((p) => p.acordo_id));

  return (agreements as unknown as SignedAgreementWithPayment[]).filter(
    (a) => !paidIds.has(a.id)
  );
}

// ─── Fetch existing payments ────────────────────────────────

async function fetchRecentPayments(tenantId: string): Promise<AsaasPayment[]> {
  const { data, error } = await supabase
    .from("asaas_payments")
    .select("id, acordo_id, valor, vencimento, tipo, numero_parcela, total_parcelas, status, pix_copia_cola, pix_qr_code_url, link_pagamento, criado_em")
    .eq("tenant_id", tenantId)
    .order("criado_em", { ascending: false })
    .limit(50);

  if (error) throw new Error(error.message);
  return (data as unknown as AsaasPayment[]) ?? [];
}

// ─── Generate payment ───────────────────────────────────────

async function generatePayment(params: {
  caso_id: string;
  acordo_id: string;
  dados_preenchidos: Record<string, unknown> | null;
}): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (!accessToken) throw new Error("Sessão inválida");

  const dp = params.dados_preenchidos ?? {};

  const res = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-payment`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({
        caso_id: params.caso_id,
        acordo_id: params.acordo_id,
        tipo_acordo: dp.tipo_acordo ?? "avista",
        valor_total: dp.valor_total ?? dp.total_value ?? 0,
        valor_entrada: dp.valor_entrada ?? 0,
        numero_parcelas: dp.numero_parcelas ?? dp.parcelas ?? 1,
        valor_parcela: dp.valor_parcela ?? 0,
        data_entrada: dp.data_entrada ?? null,
      }),
    }
  );

  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || "Falha ao gerar pagamento");
  }
}

// ─── Status badge ───────────────────────────────────────────

function PaymentStatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; className: string }> = {
    pendente: { label: "Pendente", className: "bg-[hsl(var(--status-warning))]/10 text-[hsl(var(--status-warning))] border-[hsl(var(--status-warning))]" },
    pago: { label: "Pago", className: "bg-[hsl(var(--color-success-500))]/10 text-[hsl(var(--color-success-700))] border-[hsl(var(--color-success-500))]" },
    vencido: { label: "Vencido", className: "bg-destructive/10 text-destructive border-destructive" },
    cancelado: { label: "Cancelado", className: "bg-muted text-muted-foreground border-border" },
  };
  const cfg = map[status] ?? map.pendente;
  return (
    <Badge variant="outline" className={cfg.className}>
      {cfg.label}
    </Badge>
  );
}

// ─── Agreement Row ──────────────────────────────────────────

function AgreementNeedingPaymentRow({
  agreement,
  onGenerate,
  isGenerating,
}: {
  agreement: SignedAgreementWithPayment;
  onGenerate: (id: string) => void;
  isGenerating: boolean;
}) {
  const debtorName = agreement.collection_cases?.debtor_name ?? "—";
  const totalValue = agreement.collection_cases?.total_debt_value ?? 0;
  const signedAt = agreement.assinado_em
    ? new Date(agreement.assinado_em).toLocaleDateString("pt-BR")
    : "—";

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between py-3 border-b last:border-0">
      <div className="space-y-0.5">
        <p className="text-sm font-medium">{debtorName}</p>
        <p className="text-xs text-muted-foreground">
          Valor: <strong>{formatCurrency(totalValue)}</strong> · Assinado em: {signedAt}
        </p>
      </div>
      <Button
        size="sm"
        onClick={() => onGenerate(agreement.id)}
        disabled={isGenerating}
        className="gap-1 shrink-0"
      >
        {isGenerating ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <QrCode className="h-4 w-4" />
        )}
        Gerar PIX
      </Button>
    </div>
  );
}

// ─── Page ──────────────────────────────────────────────────

export default function AutoBillingPage() {
  const { tenantId } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [generatingAll, setGeneratingAll] = useState(false);

  // Agreements without payments
  const {
    data: pending = [],
    isLoading: loadingPending,
    isError: isErrorPending,
    error: errorPending,
  } = useQuery<SignedAgreementWithPayment[]>({
    queryKey: ["auto-billing-pending", tenantId],
    queryFn: () => fetchAgreementsNeedingPayment(tenantId!),
    enabled: !!tenantId,
    refetchInterval: 30_000,
  });

  // Recent payments (realtime via polling)
  const {
    data: payments = [],
    isLoading: loadingPayments,
    isError: isErrorPayments,
  } = useQuery<AsaasPayment[]>({
    queryKey: ["auto-billing-payments", tenantId],
    queryFn: () => fetchRecentPayments(tenantId!),
    enabled: !!tenantId,
    refetchInterval: 15_000,
  });

  // Generate single
  const generateMutation = useMutation({
    mutationFn: async (agreement: SignedAgreementWithPayment) => {
      setGeneratingId(agreement.id);
      await generatePayment({
        caso_id: agreement.caso_id,
        acordo_id: agreement.id,
        dados_preenchidos: agreement.dados_preenchidos,
      });
    },
    onSuccess: () => {
      toast({ title: "PIX gerado com sucesso!" });
      queryClient.invalidateQueries({ queryKey: ["auto-billing-pending"] });
      queryClient.invalidateQueries({ queryKey: ["auto-billing-payments"] });
    },
    onError: (err: Error) => {
      toast({ title: "Erro ao gerar PIX", description: err.message, variant: "destructive" });
    },
    onSettled: () => setGeneratingId(null),
  });

  // Generate all
  const handleGenerateAll = async () => {
    if (pending.length === 0) return;
    setGeneratingAll(true);
    let successCount = 0;
    let errorCount = 0;

    for (const ag of pending) {
      try {
        await generatePayment({
          caso_id: ag.caso_id,
          acordo_id: ag.id,
          dados_preenchidos: ag.dados_preenchidos,
        });
        successCount++;
      } catch {
        errorCount++;
      }
    }

    setGeneratingAll(false);
    queryClient.invalidateQueries({ queryKey: ["auto-billing-pending"] });
    queryClient.invalidateQueries({ queryKey: ["auto-billing-payments"] });

    toast({
      title: `PIX gerados: ${successCount} com sucesso${errorCount > 0 ? `, ${errorCount} com erro` : ""}`,
    });
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Cobrança Automática</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Gere PIX para acordos assinados e acompanhe os pagamentos em tempo real
            </p>
          </div>
        </div>

        {/* Pending agreements — needs PIX */}
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-medium">
              Acordos aguardando geração de PIX
              {pending.length > 0 && (
                <Badge className="ml-2 bg-[hsl(var(--status-warning))]/10 text-[hsl(var(--status-warning))] border border-[hsl(var(--status-warning))]">
                  {pending.length}
                </Badge>
              )}
            </CardTitle>
            {pending.length > 0 && (
              <Button
                size="sm"
                onClick={handleGenerateAll}
                disabled={generatingAll}
                className="gap-1"
              >
                {generatingAll ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <QrCode className="h-4 w-4" />
                )}
                Gerar PIX para Todos
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {loadingPending ? (
              <div className="space-y-3">
                {[1, 2].map((i) => (
                  <div key={i} className="flex justify-between py-3 border-b">
                    <div>
                      <Skeleton className="h-4 w-40 mb-1" />
                      <Skeleton className="h-3 w-56" />
                    </div>
                    <Skeleton className="h-8 w-24" />
                  </div>
                ))}
              </div>
            ) : isErrorPending ? (
              <div className="py-8 text-center text-destructive flex flex-col items-center gap-2">
                <AlertTriangle className="h-5 w-5" />
                <p className="text-sm">{(errorPending as Error)?.message || "Erro ao carregar acordos"}</p>
              </div>
            ) : pending.length === 0 ? (
              <div className="py-10 text-center">
                <CheckCircle2 className="h-8 w-8 text-[hsl(var(--color-success-500))] mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">
                  Todos os acordos assinados já têm PIX gerado
                </p>
              </div>
            ) : (
              <div>
                {pending.map((ag) => (
                  <AgreementNeedingPaymentRow
                    key={ag.id}
                    agreement={ag}
                    onGenerate={(id) => {
                      const found = pending.find((a) => a.id === id);
                      if (found) generateMutation.mutate(found);
                    }}
                    isGenerating={generatingId === ag.id && generateMutation.isPending}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Generated payments */}
        <Card>
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <CardTitle className="text-base font-medium">Pagamentos Gerados</CardTitle>
            <div className="flex items-center gap-1 text-2xs text-muted-foreground">
              <RefreshCw className="h-3 w-3" />
              Atualiza a cada 15s
            </div>
          </CardHeader>
          <CardContent>
            {loadingPayments ? (
              <div className="space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex justify-between py-3 border-b">
                    <Skeleton className="h-4 w-48" />
                    <Skeleton className="h-5 w-20" />
                  </div>
                ))}
              </div>
            ) : isErrorPayments ? (
              <div className="py-8 text-center text-destructive flex flex-col items-center gap-2">
                <AlertTriangle className="h-5 w-5" />
                <p className="text-sm">Erro ao carregar pagamentos</p>
              </div>
            ) : payments.length === 0 ? (
              <div className="py-10 text-center">
                <Clock className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">Nenhum pagamento gerado ainda</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="pb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">Tipo</th>
                      <th className="pb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">Valor</th>
                      <th className="pb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">Vencimento</th>
                      <th className="pb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">Status</th>
                      <th className="pb-2 font-medium text-muted-foreground text-xs uppercase tracking-wide">PIX</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map((p) => {
                      const tipoLabel =
                        p.tipo === "avista"
                          ? "À Vista"
                          : p.numero_parcela && p.total_parcelas
                          ? `Parcela ${p.numero_parcela}/${p.total_parcelas}`
                          : p.tipo;

                      return (
                        <tr key={p.id} className="border-b last:border-0">
                          <td className="py-2.5 pr-4 text-xs">{tipoLabel}</td>
                          <td className="py-2.5 pr-4 font-medium">{formatCurrency(p.valor)}</td>
                          <td className="py-2.5 pr-4 text-muted-foreground text-xs">
                            {new Date(p.vencimento).toLocaleDateString("pt-BR")}
                          </td>
                          <td className="py-2.5 pr-4">
                            <PaymentStatusBadge status={p.status} />
                          </td>
                          <td className="py-2.5">
                            {p.pix_copia_cola ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-1"
                                onClick={() => {
                                  navigator.clipboard.writeText(p.pix_copia_cola!);
                                }}
                              >
                                <BadgeCheck className="h-3 w-3" />
                                Copiar
                              </Button>
                            ) : p.link_pagamento ? (
                              <a
                                href={p.link_pagamento}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs text-primary hover:underline"
                              >
                                Abrir link
                              </a>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
