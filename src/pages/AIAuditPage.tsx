import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Bot, Shield, TrendingUp, AlertTriangle, Activity } from "lucide-react";
import { useAIAgentActions, useAISessions } from "@/hooks/useAIAgent";
import { useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

export default function AIAuditPage() {
  const { data: actions, isLoading } = useAIAgentActions({ limit: 200 });
  const { data: sessions } = useAISessions();
  const [selectedAction, setSelectedAction] = useState<any>(null);

  const totalActions = (actions || []).length;
  const handoffActions = (actions || []).filter((a: any) => a.handoff_required).length;
  const handoffRate = totalActions > 0 ? ((handoffActions / totalActions) * 100).toFixed(1) : "0";
  const avgConfidence = totalActions > 0
    ? Math.round((actions || []).reduce((sum: number, a: any) => sum + (a.confidence_score || 0), 0) / totalActions)
    : 0;
  const totalSessions = (sessions || []).length;
  const handedOffSessions = (sessions || []).filter((s: any) => s.status === "handed_off").length;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Shield className="h-6 w-6" /> Auditoria da IA
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Registro completo e imutável de toda ação do agente</p>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-5 gap-4">
          <Card>
            <CardContent className="p-4 text-center">
              <Activity className="h-5 w-5 mx-auto text-primary mb-1" />
              <p className="text-2xl font-bold">{totalActions}</p>
              <p className="text-[10px] text-muted-foreground">Ações totais</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <AlertTriangle className="h-5 w-5 mx-auto text-amber-500 mb-1" />
              <p className="text-2xl font-bold">{handoffRate}%</p>
              <p className="text-[10px] text-muted-foreground">Taxa de handoff</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <TrendingUp className="h-5 w-5 mx-auto text-primary mb-1" />
              <p className="text-2xl font-bold">{avgConfidence}</p>
              <p className="text-[10px] text-muted-foreground">Confiança média</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <Bot className="h-5 w-5 mx-auto text-primary mb-1" />
              <p className="text-2xl font-bold">{totalSessions}</p>
              <p className="text-[10px] text-muted-foreground">Sessões</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 text-center">
              <Shield className="h-5 w-5 mx-auto text-destructive mb-1" />
              <p className="text-2xl font-bold">{handedOffSessions}</p>
              <p className="text-[10px] text-muted-foreground">Sessões escaladas</p>
            </CardContent>
          </Card>
        </div>

        {/* Actions table */}
        <Card>
          <CardHeader><CardTitle className="text-base">Log de Ações</CardTitle></CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : !actions?.length ? (
              <div className="p-12 text-center text-muted-foreground text-sm">Nenhuma ação registrada.</div>
            ) : (
              <ScrollArea className="h-[500px]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Data</TableHead>
                      <TableHead>Turno</TableHead>
                      <TableHead>Função</TableHead>
                      <TableHead>Canal</TableHead>
                      <TableHead>Confiança</TableHead>
                      <TableHead>Handoff</TableHead>
                      <TableHead>Gatilho</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(actions as any[]).map((a) => (
                      <TableRow key={a.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setSelectedAction(a)}>
                        <TableCell className="text-xs">{format(new Date(a.created_at), "dd/MM HH:mm", { locale: ptBR })}</TableCell>
                        <TableCell>{a.turn_number}</TableCell>
                        <TableCell className="text-xs font-mono">{a.function_executed || "—"}</TableCell>
                        <TableCell><Badge variant="outline" className="text-[10px]">{a.channel}</Badge></TableCell>
                        <TableCell>
                          <span className={a.confidence_score < 70 ? "text-destructive font-bold" : a.confidence_score < 85 ? "text-amber-600" : "text-green-600"}>
                            {a.confidence_score}
                          </span>
                        </TableCell>
                        <TableCell>{a.handoff_required ? <Badge variant="destructive" className="text-[10px]">Sim</Badge> : <span className="text-muted-foreground">—</span>}</TableCell>
                        <TableCell className="text-xs">{a.handoff_trigger_id || "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Detail modal */}
      <Dialog open={!!selectedAction} onOpenChange={() => setSelectedAction(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>Detalhe da Ação #{selectedAction?.turn_number}</DialogTitle>
          </DialogHeader>
          {selectedAction && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div><span className="text-muted-foreground">Função:</span> <span className="font-mono">{selectedAction.function_executed}</span></div>
                <div><span className="text-muted-foreground">Canal:</span> {selectedAction.channel}</div>
                <div><span className="text-muted-foreground">Confiança:</span> {selectedAction.confidence_score}%</div>
                <div><span className="text-muted-foreground">Handoff:</span> {selectedAction.handoff_required ? "Sim" : "Não"}</div>
                {selectedAction.handoff_trigger_id && <div className="col-span-2"><span className="text-muted-foreground">Gatilho:</span> {selectedAction.handoff_trigger_id}</div>}
              </div>
              {selectedAction.inbound_message && (
                <div>
                  <p className="text-muted-foreground font-medium mb-1">Mensagem recebida:</p>
                  <div className="bg-muted p-3 rounded text-xs">{selectedAction.inbound_message}</div>
                </div>
              )}
              {selectedAction.outbound_message && (
                <div>
                  <p className="text-muted-foreground font-medium mb-1">Resposta enviada:</p>
                  <div className="bg-primary/5 p-3 rounded text-xs border-l-2 border-primary">{selectedAction.outbound_message}</div>
                </div>
              )}
              <div>
                <p className="text-muted-foreground font-medium mb-1">Limites verificados:</p>
                <pre className="bg-muted p-3 rounded text-[10px] overflow-auto">{JSON.stringify(selectedAction.limits_checked, null, 2)}</pre>
              </div>
              <div>
                <p className="text-muted-foreground font-medium mb-1">Guardrails:</p>
                <pre className="bg-muted p-3 rounded text-[10px] overflow-auto">{JSON.stringify(selectedAction.guardrails_checked, null, 2)}</pre>
              </div>
              <div>
                <p className="text-muted-foreground font-medium mb-1">Política aplicada:</p>
                <pre className="bg-muted p-3 rounded text-[10px] overflow-auto">{JSON.stringify(selectedAction.policy_applied, null, 2)}</pre>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
