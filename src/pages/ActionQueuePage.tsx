import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Clock, CheckCircle, XCircle, AlertTriangle } from "lucide-react";
import { useActionQueue, useApproveExecution, useCancelExecution } from "@/hooks/useAutomation";
import { format } from "date-fns";

export default function ActionQueuePage() {
  const { data: queue, isLoading } = useActionQueue();
  const approve = useApproveExecution();
  const cancel = useCancelExecution();
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const pendingApproval = (queue || []).filter((q: any) => q.status === 'pending_approval');
  const scheduled = (queue || []).filter((q: any) => q.status === 'scheduled');

  const handleCancel = () => {
    if (cancelId && cancelReason) {
      cancel.mutate({ id: cancelId, reason: cancelReason }, {
        onSuccess: () => { setCancelId(null); setCancelReason(''); },
      });
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Fila de Ações</h1>
          <p className="text-sm text-muted-foreground mt-1">Ações de automação agendadas e pendentes de aprovação</p>
        </div>

        {pendingApproval.length > 0 && (
          <Card className="border-amber-300 dark:border-amber-700">
            <CardHeader>
              <CardTitle className="text-sm flex items-center gap-2 text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-4 w-4" />{pendingApproval.length} Aprovação(ões) pendente(s)
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Agendado</TableHead>
                    <TableHead>Régua</TableHead>
                    <TableHead>Etapa</TableHead>
                    <TableHead>Canal</TableHead>
                    <TableHead>Tom</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pendingApproval.map((item: any) => (
                    <TableRow key={item.id}>
                      <TableCell className="text-xs">{format(new Date(item.scheduled_for), 'dd/MM HH:mm')}</TableCell>
                      <TableCell className="text-sm">{item.collection_rules?.name || '-'}</TableCell>
                      <TableCell className="text-sm">{item.collection_rule_steps?.step_name || '-'}</TableCell>
                      <TableCell className="text-xs">{item.collection_rule_steps?.channel || '-'}</TableCell>
                      <TableCell><Badge className="bg-red-100 text-red-800 text-[10px]">Tom {item.collection_rule_steps?.tone_level}</Badge></TableCell>
                      <TableCell className="text-right">
                        <div className="flex gap-1 justify-end">
                          <Button size="sm" variant="default" onClick={() => approve.mutate(item.id)} disabled={approve.isPending}><CheckCircle className="h-3 w-3 mr-1" />Aprovar</Button>
                          <Button size="sm" variant="destructive" onClick={() => setCancelId(item.id)}><XCircle className="h-3 w-3 mr-1" />Recusar</Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader><CardTitle className="text-sm flex items-center gap-2"><Clock className="h-4 w-4" />Ações Agendadas ({scheduled.length})</CardTitle></CardHeader>
          <CardContent>
            {isLoading ? <Skeleton className="h-40 w-full" /> : scheduled.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">Nenhuma ação agendada.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Agendado</TableHead>
                    <TableHead>Régua</TableHead>
                    <TableHead>Etapa</TableHead>
                    <TableHead>Canal</TableHead>
                    <TableHead>Tom</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {scheduled.map((item: any) => (
                    <TableRow key={item.id}>
                      <TableCell className="text-xs">{format(new Date(item.scheduled_for), 'dd/MM HH:mm')}</TableCell>
                      <TableCell className="text-sm">{item.collection_rules?.name || '-'}</TableCell>
                      <TableCell className="text-sm">{item.collection_rule_steps?.step_name || '-'}</TableCell>
                      <TableCell className="text-xs">{item.collection_rule_steps?.channel || '-'}</TableCell>
                      <TableCell><Badge variant="outline" className="text-[10px]">Tom {item.collection_rule_steps?.tone_level}</Badge></TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => setCancelId(item.id)}>Cancelar</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!cancelId} onOpenChange={() => { setCancelId(null); setCancelReason(''); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Cancelar Ação</DialogTitle></DialogHeader>
          <Textarea placeholder="Justificativa obrigatória..." value={cancelReason} onChange={e => setCancelReason(e.target.value)} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelId(null)}>Voltar</Button>
            <Button variant="destructive" onClick={handleCancel} disabled={!cancelReason || cancel.isPending}>Confirmar Cancelamento</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
