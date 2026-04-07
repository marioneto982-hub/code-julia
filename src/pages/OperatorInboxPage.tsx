import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Bot, User, AlertTriangle, Shield, CheckCircle, MessageSquare,
  Send, RotateCcw, ArrowUpRight, Phone, Mail
} from "lucide-react";
import { useHandoffSummaries, useUpdateHandoffStatus, useHandoffRealtime } from "@/hooks/useAIAgent";
import { useCreateInteraction } from "@/hooks/useInteractions";
import { useState, useMemo } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { InteractionTimeline } from "@/components/timeline/InteractionTimeline";

const RISK_COLORS: Record<string, string> = {
  critical: "destructive",
  high: "destructive",
  medium: "secondary",
  low: "outline",
};

export default function OperatorInboxPage() {
  const { data: handoffs, isLoading } = useHandoffSummaries();
  const updateStatus = useUpdateHandoffStatus();
  useHandoffRealtime();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = (handoffs as any[] || []).find((h: any) => h.id === selectedId);
  const caseId = selected?.case_id;

  const [replyContent, setReplyContent] = useState("");
  const [replyChannel, setReplyChannel] = useState("whatsapp");
  const createInteraction = useCreateInteraction(caseId || "");

  const handleSendReply = () => {
    if (!replyContent.trim() || !caseId || !selected) return;
    createInteraction.mutate({
      tenant_id: selected.tenant_id,
      channel: replyChannel as any,
      emitter_type: "human" as any,
      emitter_name: "Operador",
      content: replyContent,
      content_type: "text" as any,
      delivery_status: "sent" as any,
      interaction_classification: "response" as any,
    }, {
      onSuccess: () => setReplyContent(""),
    });
  };

  const pendingHandoffs = (handoffs as any[] || []).filter(
    (h: any) => h.human_status === "waiting" || h.human_status === "in_progress"
  );

  return (
    <AppLayout>
      <div className="flex gap-0 h-[calc(100vh-80px)] -m-6">
        {/* Left: Handoff list */}
        <div className="w-80 border-r flex flex-col shrink-0">
          <div className="p-4 border-b">
            <h2 className="font-semibold text-sm">Casos Escalados</h2>
            <p className="text-xs text-muted-foreground">{pendingHandoffs.length} pendentes</p>
          </div>
          <ScrollArea className="flex-1">
            {isLoading ? (
              <div className="p-4 space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16" />)}</div>
            ) : pendingHandoffs.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">Nenhum caso pendente</div>
            ) : pendingHandoffs.map((h: any) => (
              <div key={h.id}
                className={`p-3 border-b cursor-pointer hover:bg-muted/50 transition-colors ${selectedId === h.id ? "bg-muted" : ""}`}
                onClick={() => {
                  setSelectedId(h.id);
                  if (h.human_status === "waiting") updateStatus.mutate({ id: h.id, status: "in_progress" });
                }}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium text-sm truncate">{h.collection_cases?.debtors?.name || "—"}</span>
                  {h.human_status === "waiting" && <div className="h-2 w-2 rounded-full bg-destructive shrink-0" />}
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <Badge variant="outline" className="text-[10px]">{h.handoff_trigger}</Badge>
                  <span className="text-[10px] text-muted-foreground">
                    {formatDistanceToNow(new Date(h.created_at), { locale: ptBR, addSuffix: true })}
                  </span>
                </div>
              </div>
            ))}
          </ScrollArea>
        </div>

        {/* Center + Right */}
        {!selected ? (
          <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm">
            Selecione um caso escalado para visualizar
          </div>
        ) : (
          <div className="flex-1 flex overflow-hidden">
            {/* Center: Briefing + Timeline */}
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="p-4 border-b shrink-0">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold">{selected.collection_cases?.debtors?.name || "Caso"}</h2>
                  <Badge variant={selected.human_status === "waiting" ? "destructive" : selected.human_status === "in_progress" ? "secondary" : "default"}>
                    {selected.human_status === "waiting" ? "Aguardando" : selected.human_status === "in_progress" ? "Em atendimento" : "Resolvido"}
                  </Badge>
                </div>
              </div>

              <ScrollArea className="flex-1 p-4">
                {/* Briefing cards */}
                <div className="space-y-3 mb-6">
                  {/* Conversation summary */}
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-xs flex items-center gap-1"><Bot className="h-3 w-3" />Resumo da conversa</CardTitle></CardHeader>
                    <CardContent className="text-xs">{selected.conversation_summary || "Sem resumo disponível."}</CardContent>
                  </Card>

                  {/* Objections */}
                  {(selected.detected_objections as any[])?.length > 0 && (
                    <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-xs">Objeções detectadas</CardTitle></CardHeader>
                      <CardContent className="space-y-2">
                        {(selected.detected_objections as any[]).map((obj: any, i: number) => (
                          <div key={i} className="text-xs">
                            <p className="font-medium">{obj.objection}</p>
                            <p className="text-muted-foreground">IA respondeu: {obj.ai_response}</p>
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  )}

                  {/* Risk alerts */}
                  {(selected.risk_alerts as any[])?.length > 0 && (
                    <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-xs flex items-center gap-1"><AlertTriangle className="h-3 w-3 text-destructive" />Alertas de risco</CardTitle></CardHeader>
                      <CardContent className="space-y-1">
                        {(selected.risk_alerts as any[]).map((alert: any, i: number) => (
                          <div key={i} className="flex items-center gap-2">
                            <Badge variant={RISK_COLORS[alert.level] as any} className="text-[10px]">{alert.level}</Badge>
                            <span className="text-xs">{alert.description}</span>
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  )}

                  {/* Perceived tone */}
                  {selected.perceived_tone && (
                    <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-xs">Tom percebido</CardTitle></CardHeader>
                      <CardContent className="text-xs">
                        <p>Classificação: <Badge variant="outline" className="text-[10px]">{(selected.perceived_tone as any).classification}</Badge></p>
                        <p>Sentimento: {(selected.perceived_tone as any).sentiment}</p>
                      </CardContent>
                    </Card>
                  )}

                  {/* Confidence */}
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-xs">Confiança da IA no handoff</CardTitle></CardHeader>
                    <CardContent className="text-xs">
                      <span className={selected.ai_confidence_at_handoff < 50 ? "text-destructive font-bold text-lg" : "text-lg font-bold"}>
                        {selected.ai_confidence_at_handoff ?? "—"}%
                      </span>
                      <p className="text-muted-foreground mt-1">Gatilho: {selected.handoff_trigger}</p>
                      {selected.handoff_trigger_excerpt && (
                        <p className="mt-1 italic bg-muted p-2 rounded">"{selected.handoff_trigger_excerpt}"</p>
                      )}
                    </CardContent>
                  </Card>
                </div>

                <Separator className="my-4" />

                {/* Timeline */}
                <h3 className="text-sm font-semibold mb-3">Conversa completa</h3>
                {caseId && <InteractionTimeline caseId={caseId} />}
              </ScrollArea>

              {/* Reply composer */}
              <div className="p-3 border-t shrink-0">
                <div className="flex items-center gap-2 mb-2">
                  <Select value={replyChannel} onValueChange={setReplyChannel}>
                    <SelectTrigger className="w-32 h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="whatsapp">WhatsApp</SelectItem>
                      <SelectItem value="email">E-mail</SelectItem>
                      <SelectItem value="call">Ligação</SelectItem>
                      <SelectItem value="internal_note">Nota</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex gap-2">
                  <Textarea value={replyContent} onChange={e => setReplyContent(e.target.value)} placeholder="Escrever resposta..." className="text-xs min-h-[60px]" />
                  <Button size="sm" onClick={handleSendReply} disabled={!replyContent.trim() || createInteraction.isPending}>
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Right: Actions */}
            <div className="w-64 border-l shrink-0 flex flex-col">
              <div className="p-3 border-b">
                <h3 className="text-xs font-semibold">Ações</h3>
              </div>
              <ScrollArea className="flex-1 p-3">
                <div className="space-y-2">
                  {selected.best_next_action && (
                    <Card className="border-primary/30">
                      <CardContent className="p-3">
                        <p className="text-[10px] text-muted-foreground mb-1">Sugestão da IA</p>
                        <p className="text-xs">{selected.best_next_action}</p>
                      </CardContent>
                    </Card>
                  )}

                  <Button variant="outline" size="sm" className="w-full justify-start text-xs" onClick={() => {
                    updateStatus.mutate({ id: selected.id, status: "resolved" });
                  }}>
                    <CheckCircle className="h-3 w-3 mr-2" /> Encerrar atendimento
                  </Button>

                  <Button variant="outline" size="sm" className="w-full justify-start text-xs" onClick={() => {
                    updateStatus.mutate({ id: selected.id, status: "returned_to_ai" });
                  }}>
                    <RotateCcw className="h-3 w-3 mr-2" /> Reativar IA
                  </Button>

                  <Separator />

                  {/* Case info */}
                  {selected.case_snapshot && (
                    <div className="space-y-1 text-[10px] text-muted-foreground">
                      <p>Valor: R$ {Number((selected.case_snapshot as any).total_debt || 0).toLocaleString("pt-BR")}</p>
                      <p>Estágio: {(selected.case_snapshot as any).stage}</p>
                      <p>Score: {(selected.case_snapshot as any).recovery_score}</p>
                      <p>Prioridade: {(selected.case_snapshot as any).priority}</p>
                    </div>
                  )}
                </div>
              </ScrollArea>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
