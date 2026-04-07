import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertTriangle, Clock, Shield, Users, Bot } from "lucide-react";
import { useHandoffSummaries, useUpdateHandoffStatus, useHandoffRealtime } from "@/hooks/useAIAgent";
import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useNavigate } from "react-router-dom";

const TRIGGER_LABELS: Record<string, { label: string; color: string }> = {
  debt_denial: { label: "Negação de dívida", color: "destructive" },
  value_contestation: { label: "Contestação de valor", color: "destructive" },
  out_of_policy_request: { label: "Fora da política", color: "destructive" },
  strong_irritation: { label: "Irritação", color: "destructive" },
  human_request: { label: "Pediu humano", color: "secondary" },
  legal_mention: { label: "Risco jurídico", color: "destructive" },
  high_value_case: { label: "Alto valor", color: "secondary" },
  no_progress: { label: "Sem progresso", color: "outline" },
  low_confidence: { label: "Baixa confiança", color: "outline" },
  session_timeout: { label: "Tempo esgotado", color: "outline" },
  response_violation: { label: "Violação de resposta", color: "destructive" },
};

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  waiting: { label: "Aguardando", color: "destructive" },
  in_progress: { label: "Em atendimento", color: "secondary" },
  resolved: { label: "Resolvido", color: "default" },
  returned_to_ai: { label: "Devolvido à IA", color: "outline" },
};

export default function EscalatedCasesPage() {
  const [statusFilter, setStatusFilter] = useState<string>("waiting");
  const { data: handoffs, isLoading } = useHandoffSummaries({ status: statusFilter === "all" ? undefined : statusFilter });
  const updateStatus = useUpdateHandoffStatus();
  const navigate = useNavigate();
  useHandoffRealtime();

  const waitingCount = (handoffs || []).filter((h: any) => h.human_status === "waiting").length;
  const legalRiskCount = (handoffs || []).filter((h: any) => {
    const alerts = (h as any).risk_alerts || [];
    return alerts.some((a: any) => a.level === "critical" || a.level === "high");
  }).length;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Users className="h-6 w-6" /> Painel de Casos Escalados
          </h1>
          <p className="text-sm text-muted-foreground mt-1">Casos transferidos da IA aguardando atenção humana</p>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-destructive/10 flex items-center justify-center">
                  <Clock className="h-5 w-5 text-destructive" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{waitingCount}</p>
                  <p className="text-xs text-muted-foreground">Aguardando</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-destructive/10 flex items-center justify-center">
                  <Shield className="h-5 w-5 text-destructive" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{legalRiskCount}</p>
                  <p className="text-xs text-muted-foreground">Risco jurídico</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                  <Bot className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-2xl font-bold">{(handoffs || []).length}</p>
                  <p className="text-xs text-muted-foreground">Total no filtro</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-lg bg-amber-500/10 flex items-center justify-center">
                  <AlertTriangle className="h-5 w-5 text-amber-500" />
                </div>
                <div>
                  <p className="text-2xl font-bold">
                    {(handoffs || []).filter((h: any) => h.human_status === "in_progress").length}
                  </p>
                  <p className="text-xs text-muted-foreground">Em atendimento</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <div className="flex items-center gap-3">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="waiting">Aguardando</SelectItem>
              <SelectItem value="in_progress">Em atendimento</SelectItem>
              <SelectItem value="resolved">Resolvido</SelectItem>
              <SelectItem value="returned_to_ai">Devolvido à IA</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : !handoffs?.length ? (
              <div className="p-12 text-center text-muted-foreground text-sm">Nenhum caso escalado encontrado.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Devedor</TableHead>
                    <TableHead>Gatilho</TableHead>
                    <TableHead>Confiança</TableHead>
                    <TableHead>Tempo</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Risco</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(handoffs as any[]).map((h) => {
                    const trigger = TRIGGER_LABELS[h.handoff_trigger] || { label: h.handoff_trigger, color: "outline" };
                    const status = STATUS_LABELS[h.human_status] || { label: h.human_status, color: "outline" };
                    const hasHighRisk = (h.risk_alerts || []).some((a: any) => a.level === "critical" || a.level === "high");
                    const debtorName = h.collection_cases?.debtors?.name || "—";

                    return (
                      <TableRow key={h.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/cases/${h.case_id}`)}>
                        <TableCell className="font-medium">{debtorName}</TableCell>
                        <TableCell><Badge variant={trigger.color as any}>{trigger.label}</Badge></TableCell>
                        <TableCell>
                          <span className={h.ai_confidence_at_handoff < 50 ? "text-destructive font-bold" : ""}>
                            {h.ai_confidence_at_handoff ?? "—"}%
                          </span>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {formatDistanceToNow(new Date(h.created_at), { locale: ptBR, addSuffix: true })}
                        </TableCell>
                        <TableCell><Badge variant={status.color as any}>{status.label}</Badge></TableCell>
                        <TableCell>
                          {hasHighRisk && <AlertTriangle className="h-4 w-4 text-destructive" />}
                        </TableCell>
                        <TableCell>
                          {h.human_status === "waiting" && (
                            <Button size="sm" variant="outline" onClick={(e) => {
                              e.stopPropagation();
                              updateStatus.mutate({ id: h.id, status: "in_progress" });
                            }}>
                              Assumir
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
