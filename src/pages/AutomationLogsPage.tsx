import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollText, CheckCircle, XCircle, Clock, Ban, Zap } from "lucide-react";
import { useRuleExecutions, useCollectionRules } from "@/hooks/useAutomation";
import { format } from "date-fns";

const STATUS_MAP: Record<string, { label: string; color: string; icon: typeof CheckCircle }> = {
  executed: { label: 'Executado', color: 'bg-green-100 text-green-800', icon: CheckCircle },
  blocked: { label: 'Bloqueado', color: 'bg-red-100 text-red-800', icon: Ban },
  scheduled: { label: 'Agendado', color: 'bg-blue-100 text-blue-800', icon: Clock },
  pending_approval: { label: 'Aguardando aprovação', color: 'bg-amber-100 text-amber-800', icon: Clock },
  failed: { label: 'Falhou', color: 'bg-red-100 text-red-800', icon: XCircle },
  cancelled: { label: 'Cancelado', color: 'bg-muted text-muted-foreground', icon: XCircle },
  skipped: { label: 'Pulado', color: 'bg-muted text-muted-foreground', icon: Zap },
  executing: { label: 'Executando', color: 'bg-purple-100 text-purple-800', icon: Zap },
};

export default function AutomationLogsPage() {
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [ruleFilter, setRuleFilter] = useState<string>('');
  const { data: executions, isLoading } = useRuleExecutions({ status: statusFilter || undefined, ruleId: ruleFilter || undefined });
  const { data: rules } = useCollectionRules();
  const [detail, setDetail] = useState<any>(null);

  const metrics = {
    total: executions?.length || 0,
    executed: executions?.filter(e => e.status === 'executed').length || 0,
    blocked: executions?.filter(e => e.status === 'blocked').length || 0,
    pending: executions?.filter(e => e.status === 'pending_approval').length || 0,
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Logs de Automação</h1>
          <p className="text-sm text-muted-foreground mt-1">Registro completo de execuções do motor de automação</p>
        </div>

        <div className="grid grid-cols-4 gap-4">
          <Card><CardContent className="p-4 text-center"><p className="text-2xl font-bold">{metrics.total}</p><p className="text-xs text-muted-foreground">Total</p></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><p className="text-2xl font-bold text-green-600">{metrics.executed}</p><p className="text-xs text-muted-foreground">Executados</p></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><p className="text-2xl font-bold text-red-600">{metrics.blocked}</p><p className="text-xs text-muted-foreground">Bloqueados</p></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><p className="text-2xl font-bold text-amber-600">{metrics.pending}</p><p className="text-xs text-muted-foreground">Aguardando</p></CardContent></Card>
        </div>

        <div className="flex gap-3">
          <Select value={statusFilter} onValueChange={v => setStatusFilter(v === 'all' ? '' : v)}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {Object.entries(STATUS_MAP).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={ruleFilter} onValueChange={v => setRuleFilter(v === 'all' ? '' : v)}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Régua" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              {(rules || []).map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {isLoading ? <Skeleton className="h-60 w-full" /> : (executions || []).length === 0 ? (
          <Card><CardContent className="py-12 text-center text-muted-foreground">Nenhuma execução encontrada.</CardContent></Card>
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Régua</TableHead>
                  <TableHead>Etapa</TableHead>
                  <TableHead>Canal</TableHead>
                  <TableHead>Tom</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Motivo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(executions || []).map((ex: any) => {
                  const sm = STATUS_MAP[ex.status] || STATUS_MAP.executed;
                  return (
                    <TableRow key={ex.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setDetail(ex)}>
                      <TableCell className="text-xs">{format(new Date(ex.scheduled_for), 'dd/MM/yy HH:mm')}</TableCell>
                      <TableCell className="text-sm">{ex.collection_rules?.name || '-'}</TableCell>
                      <TableCell className="text-sm">{ex.collection_rule_steps?.step_name || '-'}</TableCell>
                      <TableCell className="text-xs">{ex.collection_rule_steps?.channel || '-'}</TableCell>
                      <TableCell><Badge variant="outline" className="text-[10px]">Tom {ex.collection_rule_steps?.tone_level || '-'}</Badge></TableCell>
                      <TableCell><Badge className={sm.color}>{sm.label}</Badge></TableCell>
                      <TableCell className="text-xs text-muted-foreground truncate max-w-[200px]">{ex.block_reason || '-'}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>

      <Dialog open={!!detail} onOpenChange={() => setDetail(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Detalhe da Execução</DialogTitle></DialogHeader>
          {detail && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div><span className="text-muted-foreground">Régua:</span> {detail.collection_rules?.name}</div>
                <div><span className="text-muted-foreground">Etapa:</span> {detail.collection_rule_steps?.step_name}</div>
                <div><span className="text-muted-foreground">Agendado:</span> {format(new Date(detail.scheduled_for), 'dd/MM/yy HH:mm')}</div>
                <div><span className="text-muted-foreground">Executado:</span> {detail.executed_at ? format(new Date(detail.executed_at), 'dd/MM/yy HH:mm') : '-'}</div>
              </div>
              {detail.block_reason && <div className="p-2 bg-destructive/10 rounded text-destructive text-xs">{detail.block_reason}</div>}
              {detail.content_sent && <div><p className="text-muted-foreground text-xs mb-1">Conteúdo enviado:</p><p className="bg-muted p-2 rounded text-xs">{detail.content_sent}</p></div>}
              {detail.eligibility_snapshot && Object.keys(detail.eligibility_snapshot).length > 0 && (
                <div><p className="text-muted-foreground text-xs mb-1">Snapshot de elegibilidade:</p><pre className="bg-muted p-2 rounded text-[10px] overflow-auto max-h-40">{JSON.stringify(detail.eligibility_snapshot, null, 2)}</pre></div>
              )}
              {detail.guardrails_snapshot && Object.keys(detail.guardrails_snapshot).length > 0 && (
                <div><p className="text-muted-foreground text-xs mb-1">Guardrails:</p><pre className="bg-muted p-2 rounded text-[10px] overflow-auto max-h-40">{JSON.stringify(detail.guardrails_snapshot, null, 2)}</pre></div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
