import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckCircle, XCircle, FileText, Send, ArrowLeft, Save, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export default function AgreementReviewPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [editedFields, setEditedFields] = useState<Record<string, string>>({});

  const { data: agreement, isLoading, isError, error } = useQuery({
    queryKey: ["agreement-detail", id],
    queryFn: async () => {
      if (!id) return null;
      const { data, error } = await supabase
        .from("signed_agreements" as any)
        .select("*, debtors:devedor_id(name, nome)")
        .eq("id", id)
        .single();
      if (error) throw error;
      if (data && !(data as any).visto_pelo_gestor) {
        await supabase.from("signed_agreements" as any).update({ visto_pelo_gestor: true }).eq("id", id);
      }
      return data as any;
    },
    enabled: !!id,
  });

  const dados = { ...(agreement?.dados_preenchidos || {}), ...editedFields };
  const html = agreement?.conteudo_gerado_html || "<p>Sem conteúdo</p>";
  const hasPending = html.includes("[DADO PENDENTE]");

  const FIELD_GROUPS = [
    { label: "Devedor", fields: ["NOME_DEVEDOR", "CPF_DEVEDOR", "RG_DEVEDOR", "ENDERECO_DEVEDOR", "NUMERO_ENDERECO", "BAIRRO", "CIDADE", "UF", "CEP_DEVEDOR"] },
    { label: "Dívida", fields: ["VALOR_ORIGINAL", "DATA_VENCIMENTO_ORIGINAL", "DIAS_ATRASO", "ORIGEM_DIVIDA", "LOJA_ORIGEM"] },
    { label: "Acordo", fields: ["VALOR_ACORDADO", "PERCENTUAL_DESCONTO", "TIPO_ACORDO", "VALOR_ENTRADA", "DATA_ENTRADA", "NUMERO_PARCELAS", "VALOR_PARCELA", "DATA_PRIMEIRA_PARCELA", "DATA_ULTIMA_PARCELA", "FORMA_PAGAMENTO"] },
    { label: "Assinatura", fields: ["DATA_ASSINATURA", "CIDADE_ASSINATURA", "NOME_EMPRESA_CREDORA", "CNPJ_EMPRESA", "CIDADE_FORO"] },
  ];

  const saveMutation = useMutation({
    mutationFn: async () => {
      const merged = { ...agreement?.dados_preenchidos, ...editedFields };
      await supabase.from("signed_agreements" as any).update({
        dados_preenchidos: merged,
        atualizado_em: new Date().toISOString(),
      }).eq("id", id);
    },
    onSuccess: () => {
      toast.success("Rascunho salvo");
      queryClient.invalidateQueries({ queryKey: ["agreement-detail", id] });
    },
  });

  const approveMutation = useMutation({
    mutationFn: async () => {
      // Save fields first
      const merged = { ...agreement?.dados_preenchidos, ...editedFields };
      await supabase.from("signed_agreements" as any).update({
        dados_preenchidos: merged,
        status: "aprovado",
        revisado_por: profile?.user_id,
        revisado_em: new Date().toISOString(),
        atualizado_em: new Date().toISOString(),
      }).eq("id", id);

      // Trigger ZapSign
      await supabase.functions.invoke("send-to-zapsign", {
        body: { agreement_id: id, tenant_id: agreement?.tenant_id },
      });
    },
    onSuccess: () => {
      toast.success("Acordo aprovado e enviado para assinatura!");
      queryClient.invalidateQueries({ queryKey: ["agreement-detail", id] });
    },
    onError: (e) => toast.error(`Erro: ${e.message}`),
  });

  const rejectMutation = useMutation({
    mutationFn: async () => {
      await supabase.from("signed_agreements" as any).update({
        status: "recusado",
        motivo_rejeicao: rejectReason,
        revisado_por: profile?.user_id,
        revisado_em: new Date().toISOString(),
        atualizado_em: new Date().toISOString(),
      }).eq("id", id);
    },
    onSuccess: () => {
      toast.success("Acordo rejeitado");
      setRejectOpen(false);
      navigate("/agreements");
    },
  });

  if (isLoading) {
    return <AppLayout><div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-96 w-full" /></div></AppLayout>;
  }

  if (isError) {
    return (
      <AppLayout>
        <Card>
          <CardContent className="py-10 text-center text-destructive flex flex-col items-center gap-2">
            <AlertTriangle className="h-5 w-5" />
            <span>{(error as Error)?.message || "Erro ao carregar acordo para revisão."}</span>
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  if (!agreement) {
    return (
      <AppLayout>
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            Acordo não encontrado.
          </CardContent>
        </Card>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/agreements")}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-xl font-bold">Revisão de Acordo</h1>
            <p className="text-sm text-muted-foreground">{agreement.debtors?.name || agreement.debtors?.nome}</p>
          </div>
          <Badge className="ml-auto">{agreement.status}</Badge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6">
          {/* Document Preview */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2"><FileText className="h-4 w-4" /> Preview do Documento</CardTitle>
            </CardHeader>
            <CardContent>
              <div
                className="border rounded-lg p-6 bg-white text-black max-h-[600px] overflow-y-auto prose prose-sm"
                dangerouslySetInnerHTML={{ __html: html }}
              />
            </CardContent>
          </Card>

          {/* Fields Panel */}
          <div className="space-y-4">
            {hasPending && (
              <Card className="border-destructive">
                <CardContent className="p-3">
                  <p className="text-sm text-destructive font-medium">⚠ Campos pendentes detectados</p>
                  <p className="text-xs text-muted-foreground">Preencha todos os campos antes de aprovar</p>
                </CardContent>
              </Card>
            )}

            {FIELD_GROUPS.map((group) => (
              <Card key={group.label}>
                <CardHeader className="pb-2 pt-3 px-4">
                  <CardTitle className="text-sm">{group.label}</CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-3 space-y-2">
                  {group.fields.map((field) => {
                    const val = dados[field] || "";
                    const isPending = !val || val === "[DADO PENDENTE]";
                    return (
                      <div key={field} className="flex items-center gap-2">
                        {isPending ? <XCircle className="h-3.5 w-3.5 text-destructive shrink-0" /> : <CheckCircle className="h-3.5 w-3.5 text-green-600 shrink-0" />}
                        <div className="flex-1 min-w-0">
                          <Label className="text-[10px] text-muted-foreground uppercase">{field.replace(/_/g, " ")}</Label>
                          <Input
                            className={`h-7 text-xs ${isPending ? "border-destructive" : ""}`}
                            value={editedFields[field] ?? (dados[field] || "")}
                            onChange={(e) => setEditedFields({ ...editedFields, [field]: e.target.value })}
                          />
                        </div>
                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            ))}

            {/* Actions */}
            {agreement.status === "aguardando_revisao" && (
              <div className="flex flex-col gap-2">
                <Button variant="outline" className="w-full" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                  <Save className="h-4 w-4 mr-2" /> Salvar Rascunho
                </Button>
                <Button variant="destructive" className="w-full" onClick={() => setRejectOpen(true)}>
                  <XCircle className="h-4 w-4 mr-2" /> Rejeitar
                </Button>
                <Button className="w-full" onClick={() => approveMutation.mutate()} disabled={hasPending || approveMutation.isPending}>
                  <Send className="h-4 w-4 mr-2" /> {approveMutation.isPending ? "Enviando..." : "Aprovar e Enviar p/ Assinatura"}
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Rejeitar Acordo</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Motivo da rejeição</Label>
              <Textarea value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Descreva o motivo..." />
            </div>
            <Button variant="destructive" className="w-full" onClick={() => rejectMutation.mutate()} disabled={!rejectReason || rejectMutation.isPending}>
              Confirmar Rejeição
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
