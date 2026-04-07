import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, XCircle, AlertTriangle, Clock, FileText, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency } from "@/hooks/useDashboardMetrics";
import { PENDING_AGREEMENT_REVIEW_STATUS } from "@/constants/agreement-review";
import { AgreementDocumentPaper } from "@/components/agreements/AgreementDocumentPaper";

// ─── Zod Schema ────────────────────────────────────────────
const rejectSchema = z.object({
  motivo: z
    .string()
    .min(1, "O motivo é obrigatório")
    .min(10, "Descreva o motivo com pelo menos 10 caracteres")
    .max(500, "Máximo 500 caracteres"),
});
type RejectForm = z.infer<typeof rejectSchema>;

// ─── Types ─────────────────────────────────────────────────

interface PendingAgreement {
  id: string;
  caso_id: string;
  devedor_id: string;
  dados_preenchidos: Record<string, unknown> | null;
  conteudo_gerado_html: string | null;
  status: string;
  criado_em: string;
  collection_cases: {
    id: string;
    total_debt: number | null;
    debtor_id: string;
    debtors: { name: string | null } | null;
  } | null;
  document_templates: {
    name: string;
  } | null;
}

// ─── Fetch ─────────────────────────────────────────────────

async function fetchPendingAgreements(tenantId: string): Promise<PendingAgreement[]> {
  const { data, error } = await supabase
    .from("signed_agreements")
    .select(`
      id, caso_id, devedor_id, dados_preenchidos, conteudo_gerado_html,
      status, criado_em,
      collection_cases (
        id,
        total_debt,
        debtor_id,
        debtors ( name )
      ),
      document_templates ( name )
    `)
    .eq("tenant_id", tenantId)
    .eq("status", PENDING_AGREEMENT_REVIEW_STATUS)
    .order("criado_em", { ascending: false });

  if (error) throw new Error(error.message);
  return (data as unknown as PendingAgreement[]) ?? [];
}

// ─── Send to ZapSign ───────────────────────────────────────

async function sendToZapSign(agreementId: string): Promise<void> {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (!accessToken) throw new Error("Sessão inválida");

  const res = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-to-zapsign`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({ agreement_id: agreementId }),
    }
  );

  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.ok === false) {
    throw new Error(json?.error || "Falha ao enviar para ZapSign");
  }
}

// ─── Row Component ─────────────────────────────────────────

function AgreementRow({
  agreement,
  onApprove,
  onReject,
  isApproving,
}: {
  agreement: PendingAgreement;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  isApproving: boolean;
}) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);

  const debtorName = agreement.collection_cases?.debtors?.name ?? "—";
  const totalValue = Number(agreement.collection_cases?.total_debt ?? 0);
  const templateName = agreement.document_templates?.name ?? "Contrato";
  const closedAt = new Date(agreement.criado_em).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const dados = agreement.dados_preenchidos as Record<string, unknown> | null;
  const parcelas = dados?.num_parcelas ?? dados?.numero_parcelas ?? "—";
  const resumoAcordo = dados?.resumo_acordo as string | undefined;
  const hasValidPreview = !!agreement.conteudo_gerado_html && agreement.conteudo_gerado_html.length > 100;

  return (
    <Card className="border border-border">
      <CardContent className="p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          {/* Info */}
          <div className="flex-1 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold text-sm">{debtorName}</h3>
              <Badge variant="outline" className="text-[hsl(var(--status-warning))] border-[hsl(var(--status-warning))]">
                <Clock className="h-3 w-3 mr-1" />
                Aguardando revisão
              </Badge>
            </div>
            <div className="text-sm text-muted-foreground flex flex-wrap gap-x-4 gap-y-0.5">
              <span>Valor: <strong className="text-foreground">{formatCurrency(totalValue)}</strong></span>
              <span>Parcelas: <strong className="text-foreground">{String(parcelas)}</strong></span>
              {resumoAcordo && <span>Acordo: <strong className="text-foreground">{resumoAcordo}</strong></span>}
              <span>Template: <strong className="text-foreground">{templateName}</strong></span>
              <span>Fechado em: <strong className="text-foreground">{closedAt}</strong></span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setExpanded((e) => !e)}
              className="gap-1"
            >
              <FileText className="h-4 w-4" />
              {expanded ? "Fechar documento" : "Ver documento completo"}
              {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="gap-1"
              onClick={() => navigate(`/agreements/${agreement.id}`)}
            >
              Revisar e editar
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={() => onReject(agreement.id)}
              disabled={isApproving}
            >
              <XCircle className="h-4 w-4 mr-1" />
              Rejeitar
            </Button>
            <Button
              size="sm"
              className="bg-[hsl(var(--color-success-600))] hover:bg-[hsl(var(--color-success-700))] text-white"
              onClick={() => onApprove(agreement.id)}
              disabled={isApproving || !hasValidPreview}
              title={!hasValidPreview ? "Documento não disponível — aprovação bloqueada" : ""}
            >
              {isApproving ? (
                <Loader2 className="h-4 w-4 mr-1 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4 mr-1" />
              )}
              Aprovar e Enviar ZapSign
            </Button>
          </div>
        </div>

        {/* Document preview — full readable document, not JSON dump */}
        {expanded && (
          <div className="mt-4 border-t pt-4">
            {!hasValidPreview && (
              <div className="flex items-center gap-2 text-destructive bg-destructive/10 rounded-md p-3 mb-3">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <p className="text-sm">Documento não disponível ou incompleto. Aprovação bloqueada até o documento ser gerado corretamente.</p>
              </div>
            )}

            {hasValidPreview ? (
              <AgreementDocumentPaper
                html={agreement.conteudo_gerado_html || ""}
                editMode={false}
              />
            ) : (
              <p className="text-sm text-muted-foreground italic text-center py-6">
                O documento ainda não foi gerado. Não é possível aprovar sem visualizar o contrato completo.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ─── Page ──────────────────────────────────────────────────

export default function ApprovalQueuePage() {
  const { tenantId } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // Reject dialog state
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);

  const rejectForm = useForm<RejectForm>({
    resolver: zodResolver(rejectSchema),
    defaultValues: { motivo: "" },
  });

  // Query
  const {
    data: agreements = [],
    isLoading,
    isError,
    error,
  } = useQuery<PendingAgreement[]>({
    queryKey: ["approval-queue", tenantId],
    queryFn: () => fetchPendingAgreements(tenantId!),
    enabled: !!tenantId,
    refetchInterval: 30_000,
  });

  // Approve mutation
  const approveMutation = useMutation({
    mutationFn: async (id: string) => {
      setApprovingId(id);
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData?.user?.id ?? null;
      const now = new Date().toISOString();
      const { data: reviewed, error: revErr } = await supabase
        .from("signed_agreements")
        .update({
          revisado_em: now,
          revisado_por: uid,
          visto_pelo_gestor: true,
          atualizado_em: now,
        })
        .eq("id", id)
        .eq("status", PENDING_AGREEMENT_REVIEW_STATUS)
        .select("id");
      if (revErr) throw new Error(revErr.message);
      if (!reviewed?.length) {
        throw new Error("Este acordo não está mais aguardando revisão (atualize a página).");
      }
      await sendToZapSign(id);
    },
    onSuccess: () => {
      toast({
        title: "Contrato enviado para assinatura",
        description: "O devedor receberá o link de assinatura via WhatsApp.",
      });
      queryClient.invalidateQueries({ queryKey: ["approval-queue"] });
      queryClient.invalidateQueries({ queryKey: ["pending-approvals-count"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-kpi-pending-agreements"] });
    },
    onError: (err: Error) => {
      toast({
        title: "Erro ao enviar contrato",
        description: err.message,
        variant: "destructive",
      });
    },
    onSettled: () => setApprovingId(null),
  });

  // Reject mutation
  const rejectMutation = useMutation({
    mutationFn: async ({ id, notes }: { id: string; notes: string }) => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData?.user?.id ?? null;
      const now = new Date().toISOString();
      const { data: rejected, error: updErr } = await supabase
        .from("signed_agreements")
        .update({
          status: "recusado",
          motivo_rejeicao: notes,
          revisado_em: now,
          revisado_por: uid,
          visto_pelo_gestor: true,
          atualizado_em: now,
        })
        .eq("id", id)
        .eq("status", PENDING_AGREEMENT_REVIEW_STATUS)
        .select("id");
      if (updErr) throw new Error(updErr.message);
      if (!rejected?.length) {
        throw new Error("Este acordo não está mais aguardando revisão (atualize a página).");
      }
    },
    onSuccess: () => {
      toast({ title: "Acordo rejeitado" });
      setRejectId(null);
      rejectForm.reset();
      queryClient.invalidateQueries({ queryKey: ["approval-queue"] });
      queryClient.invalidateQueries({ queryKey: ["pending-approvals-count"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-kpi-pending-agreements"] });
    },
    onError: (err: Error) => {
      toast({
        title: "Erro ao rejeitar acordo",
        description: err.message,
        variant: "destructive",
      });
    },
  });

  const handleRejectConfirm = rejectForm.handleSubmit((values) => {
    if (!rejectId) return;
    rejectMutation.mutate({ id: rejectId, notes: values.motivo });
  });

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Fila de Aprovação de Acordos</h1>
            <p className="text-sm text-muted-foreground mt-0.5">
              Acordos fechados pela IA aguardando revisão humana antes de envio para assinatura
            </p>
          </div>
          {agreements.length > 0 && (
            <Badge className="bg-destructive text-destructive-foreground text-sm px-3 py-1">
              {agreements.length} pendente{agreements.length > 1 ? "s" : ""}
            </Badge>
          )}
        </div>

        {/* Content */}
        {isLoading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Card key={i}>
                <CardContent className="p-5">
                  <Skeleton className="h-4 w-48 mb-3" />
                  <Skeleton className="h-3 w-full mb-1" />
                  <Skeleton className="h-3 w-3/4" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : isError ? (
          <Card>
            <CardContent className="p-10 text-center text-destructive flex flex-col items-center gap-2">
              <AlertTriangle className="h-6 w-6" />
              <p className="text-sm">{(error as Error)?.message || "Erro ao carregar a fila de aprovação"}</p>
            </CardContent>
          </Card>
        ) : agreements.length === 0 ? (
          <Card>
            <CardContent className="p-12 text-center">
              <CheckCircle2 className="h-10 w-10 text-[hsl(var(--color-success-500))] mx-auto mb-3" />
              <p className="font-medium text-sm">Nenhum acordo pendente de aprovação</p>
              <p className="text-sm text-muted-foreground mt-1">
                Quando a IA fechar um acordo, ele aparecerá aqui para revisão.
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {agreements.map((ag) => (
              <AgreementRow
                key={ag.id}
                agreement={ag}
                onApprove={(id) => approveMutation.mutate(id)}
                onReject={(id) => {
                  setRejectId(id);
                  rejectForm.reset();
                }}
                isApproving={approvingId === ag.id && approveMutation.isPending}
              />
            ))}
          </div>
        )}
      </div>

      {/* Reject Dialog */}
      <Dialog open={!!rejectId} onOpenChange={(o) => { if (!o) { setRejectId(null); rejectForm.reset(); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeitar acordo</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRejectConfirm}>
            <div className="space-y-3 py-2">
              <Label htmlFor="motivo">Motivo da rejeição</Label>
              <Textarea
                id="motivo"
                placeholder="Descreva o motivo para rejeitar este acordo..."
                rows={4}
                {...rejectForm.register("motivo")}
                aria-describedby={rejectForm.formState.errors.motivo ? "motivo-error" : undefined}
              />
              {rejectForm.formState.errors.motivo && (
                <p id="motivo-error" className="text-sm text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {rejectForm.formState.errors.motivo.message}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => { setRejectId(null); rejectForm.reset(); }}>
                Cancelar
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={rejectMutation.isPending}
              >
                {rejectMutation.isPending ? (
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                ) : (
                  <XCircle className="h-4 w-4 mr-1" />
                )}
                Confirmar Rejeição
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
