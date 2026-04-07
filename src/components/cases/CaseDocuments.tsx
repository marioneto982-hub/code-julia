import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { formatCurrency as formatCurrencyNum } from "@/lib/formatting";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { CheckCircle2, Eye, FileText, Loader2, Send, XCircle } from "lucide-react";
import type { CaseDocument } from "@/hooks/useCaseData";

interface Props {
  documents: CaseDocument[];
  isLoading: boolean;
  caseId?: string;
  tenantId?: string;
}

interface SignedAgreement {
  id: string;
  caso_id: string;
  tenant_id: string;
  devedor_id: string;
  status: string;
  conteudo_gerado_html: string | null;
  dados_preenchidos: Record<string, any> | null;
  criado_em: string | null;
  atualizado_em: string | null;
  motivo_rejeicao: string | null;
  zapsign_link_devedor: string | null;
  debtors: { name: string | null } | null;
}

const statusConfig: Record<string, { label: string; cls: string }> = {
  rascunho: { label: "Rascunho", cls: "bg-gray-100 text-gray-700" },
  gerando: { label: "Gerando...", cls: "bg-blue-100 text-blue-700" },
  aguardando_revisao: { label: "Aguardando revisão", cls: "bg-yellow-100 text-yellow-800" },
  aprovado: { label: "Aprovado", cls: "bg-green-100 text-green-800" },
  enviado_assinatura: { label: "Enviado assinatura", cls: "bg-orange-100 text-orange-800" },
  assinado: { label: "Assinado", cls: "bg-emerald-100 text-emerald-800" },
  recusado: { label: "Recusado", cls: "bg-red-100 text-red-800" },
};

function formatCurrency(v: number | string | undefined) {
  return formatCurrencyNum(Number(v ?? 0));
}

export function CaseDocuments({ documents, isLoading, caseId, tenantId }: Props) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [previewAgreement, setPreviewAgreement] = useState<SignedAgreement | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [confirmApproveId, setConfirmApproveId] = useState<string | null>(null);

  // Fetch signed_agreements for this case
  const agreementsQuery = useQuery({
    queryKey: ["case-signed-agreements", caseId],
    enabled: !!caseId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("signed_agreements")
        .select("id, caso_id, tenant_id, devedor_id, status, conteudo_gerado_html, dados_preenchidos, criado_em, atualizado_em, motivo_rejeicao, zapsign_link_devedor, debtors:devedor_id(name)")
        .eq("caso_id", caseId!)
        .order("criado_em", { ascending: false });
      if (error) throw error;
      return (data ?? []) as SignedAgreement[];
    },
  });

  // Approve → update status then send to ZapSign
  const approveMutation = useMutation({
    mutationFn: async (agreementId: string) => {
      // First update status to aprovado
      const { error: upErr } = await supabase
        .from("signed_agreements")
        .update({ status: "aprovado", visto_pelo_gestor: true, revisado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() })
        .eq("id", agreementId);
      if (upErr) throw upErr;

      // Then send to ZapSign
      const { data, error } = await supabase.functions.invoke("send-to-zapsign", {
        body: { agreement_id: agreementId },
      });
      if (error) throw error;
      const result = data as { success?: boolean; error?: string };
      if (!result?.success) throw new Error(result?.error || "Erro ao enviar para ZapSign");
      return result;
    },
    onSuccess: () => {
      toast({ title: "Acordo aprovado e enviado", description: "O link de assinatura foi enviado ao devedor via WhatsApp." });
      queryClient.invalidateQueries({ queryKey: ["case-signed-agreements", caseId] });
      setPreviewAgreement(null);
    },
    onError: (err: any) => {
      toast({ title: "Erro ao aprovar", description: err?.message || "Erro desconhecido", variant: "destructive" });
    },
  });

  // Reject
  const rejectMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await supabase
        .from("signed_agreements")
        .update({ status: "recusado", motivo_rejeicao: reason, visto_pelo_gestor: true, revisado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Acordo recusado", description: "O motivo foi registrado." });
      queryClient.invalidateQueries({ queryKey: ["case-signed-agreements", caseId] });
      setRejectId(null);
      setRejectReason("");
      setPreviewAgreement(null);
    },
    onError: (err: any) => {
      toast({ title: "Erro ao recusar", description: err?.message || "Erro desconhecido", variant: "destructive" });
    },
  });

  const agreements = agreementsQuery.data ?? [];
  const allDocs = documents;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Documentos e Confissões ({allDocs.length + agreements.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Signed Agreements Section */}
        {agreements.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Confissões de Dívida</p>
            {agreements.map((a) => {
              const st = statusConfig[a.status] || statusConfig.rascunho;
              const debtorName = a.debtors?.name || "Devedor";
              const valorTotal = a.dados_preenchidos?.valor_total || a.dados_preenchidos?.VALOR_TOTAL;
              const parcelas = a.dados_preenchidos?.num_parcelas || a.dados_preenchidos?.NUM_PARCELAS;
              return (
                <div key={a.id} className="flex items-center gap-3 p-3 rounded-md border">
                  <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium truncate">{debtorName}</p>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${st.cls}`}>{st.label}</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {valorTotal ? formatCurrency(valorTotal) : "—"} {parcelas ? `em ${parcelas}x` : ""}
                      {a.criado_em && <> · {new Date(a.criado_em).toLocaleDateString("pt-BR")}</>}
                    </p>
                    {a.motivo_rejeicao && <p className="text-xs text-red-600 mt-0.5">Motivo: {a.motivo_rejeicao}</p>}
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => setPreviewAgreement(a)} title="Preview">
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                    {a.status === "aguardando_revisao" && (
                      <>
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-green-600 hover:text-green-700" onClick={() => setConfirmApproveId(a.id)} disabled={approveMutation.isPending} title="Aprovar">
                          {approveMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        </Button>
                        <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-600 hover:text-red-700" onClick={() => { setRejectId(a.id); setRejectReason(""); }} title="Recusar">
                          <XCircle className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    )}
                    {a.zapsign_link_devedor && (
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-blue-600" onClick={() => window.open(a.zapsign_link_devedor!, "_blank")} title="Link assinatura">
                        <Send className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Legacy Documents Section */}
        {allDocs.length > 0 && (
          <div className="space-y-2">
            {agreements.length > 0 && <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Outros Documentos</p>}
            {allDocs.map((d) => (
              <div key={d.id} className="flex items-center gap-3 p-3 rounded-md border">
                <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{d.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {d.type} · {new Date(d.created_at).toLocaleDateString("pt-BR")}
                  </p>
                  {d.description && <p className="text-xs text-muted-foreground mt-0.5">{d.description}</p>}
                </div>
              </div>
            ))}
          </div>
        )}

        {allDocs.length === 0 && agreements.length === 0 && !isLoading && !agreementsQuery.isLoading && (
          <p className="text-sm text-muted-foreground">Nenhum documento ou confissão vinculada</p>
        )}
        {(isLoading || agreementsQuery.isLoading) && <p className="text-sm text-muted-foreground">Carregando...</p>}
      </CardContent>

      {/* Preview Modal */}
      <Dialog open={!!previewAgreement} onOpenChange={(open) => { if (!open) setPreviewAgreement(null); }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {previewAgreement && (
            <>
              <DialogHeader>
                <DialogTitle>{previewAgreement.debtors?.name || "Confissão de Dívida"}</DialogTitle>
                <div className="flex items-center gap-2 mt-1">
                  <Badge className={statusConfig[previewAgreement.status]?.cls || ""}>{statusConfig[previewAgreement.status]?.label || previewAgreement.status}</Badge>
                  {previewAgreement.criado_em && <span className="text-xs text-muted-foreground">Criado em {new Date(previewAgreement.criado_em).toLocaleString("pt-BR")}</span>}
                </div>
              </DialogHeader>
              <Separator />
              <div className="rounded-lg border bg-muted/20 p-4 font-mono text-xs whitespace-pre-wrap max-h-96 overflow-y-auto">
                {previewAgreement.conteudo_gerado_html || "Conteúdo não disponível"}
              </div>
              {previewAgreement.status === "aguardando_revisao" && (
                <DialogFooter className="flex-row justify-between pt-2">
                  <Button variant="destructive" size="sm" onClick={() => { setRejectId(previewAgreement.id); setRejectReason(""); }} disabled={rejectMutation.isPending}>
                    Recusar
                  </Button>
                  <Button size="sm" className="bg-green-600 hover:bg-green-700" onClick={() => setConfirmApproveId(previewAgreement.id)} disabled={approveMutation.isPending}>
                    {approveMutation.isPending ? <><Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />Enviando...</> : "Aprovar e Enviar ZapSign"}
                  </Button>
                </DialogFooter>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Approve Confirmation */}
      <AlertDialog open={!!confirmApproveId} onOpenChange={(open) => { if (!open) setConfirmApproveId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar aprovação</AlertDialogTitle>
            <AlertDialogDescription>
              Ao aprovar, o documento será enviado para assinatura digital via ZapSign e o devedor receberá o link por WhatsApp. Deseja continuar?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-green-600 hover:bg-green-700" onClick={() => { if (confirmApproveId) { approveMutation.mutate(confirmApproveId); setConfirmApproveId(null); } }}>
              Confirmar e Enviar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reject Modal */}
      <Dialog open={!!rejectId} onOpenChange={(open) => { if (!open) { setRejectId(null); setRejectReason(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Recusar acordo</DialogTitle>
          </DialogHeader>
          <Textarea placeholder="Motivo da rejeição..." value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} rows={3} />
          <DialogFooter>
            <Button variant="outline" onClick={() => { setRejectId(null); setRejectReason(""); }}>Cancelar</Button>
            <Button variant="destructive" onClick={() => { if (rejectId && rejectReason.trim()) rejectMutation.mutate({ id: rejectId, reason: rejectReason.trim() }); }} disabled={rejectMutation.isPending || !rejectReason.trim()}>
              {rejectMutation.isPending ? <><Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />Rejeitando...</> : "Confirmar Rejeição"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
