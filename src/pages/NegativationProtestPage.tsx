import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { AlertTriangle, Shield, FileText, Clock, Ban, CheckCircle, XCircle, Inbox } from "lucide-react";
import {
  useNegativationRecords,
  useProtestRecords,
  useNegativationStats,
  useSubmitNegativation,
} from "@/hooks/useNegativation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";

const statusColors: Record<string, string> = {
  pending_notification: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
  notification_sent: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  pending_approval: "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200",
  approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200",
  submitted: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200",
  active: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
  payment_received: "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
  removed: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
  expired: "bg-muted text-muted-foreground",
  refused: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
  cancelled: "bg-muted text-muted-foreground",
  failed: "bg-destructive/10 text-destructive",
  intimation_sent: "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
  payment_window_open: "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
};

const statusLabels: Record<string, string> = {
  pending_notification: "Notificação Pendente",
  notification_sent: "Notificação Enviada",
  pending_approval: "Aguardando Aprovação",
  approved: "Aprovada",
  submitted: "Submetida",
  active: "Ativa",
  payment_received: "Pagamento Recebido",
  removed: "Removida",
  expired: "Expirada",
  refused: "Recusada",
  cancelled: "Cancelada",
  failed: "Falhou",
  intimation_sent: "Intimação Enviada",
  payment_window_open: "Prazo de Pagamento",
};

function formatCurrency(v: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
}

function formatDate(d: string | null) {
  if (!d) return "—";
  try {
    return format(new Date(d), "dd/MM/yyyy", { locale: ptBR });
  } catch {
    return d;
  }
}

export default function NegativationProtestPage() {
  const [tab, setTab] = useState("negativations");
  const { data: negRecords, isLoading: negLoading, error: negError, refetch: negRefetch } = useNegativationRecords();
  const { data: proRecords, isLoading: proLoading, error: proError, refetch: proRefetch } = useProtestRecords();
  const { data: stats, isLoading: statsLoading } = useNegativationStats();
  const submitNeg = useSubmitNegativation();

  const handleRemove = async (id: string) => {
    try {
      await submitNeg.mutateAsync({ negativation_id: id, action: "remove" });
      toast.success("Negativação removida com sucesso");
    } catch {
      toast.error("Erro ao remover negativação");
    }
  };

  const pendingRemovalRecords = (negRecords || []).filter((n) => n.status === "payment_received");

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Negativações e Protestos</h1>
          <p className="text-muted-foreground">Gerenciamento de negativação em birôs e protesto em cartório</p>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <Card>
            <CardContent className="pt-4 pb-3">
              <div className="text-sm text-muted-foreground">Negativações Ativas</div>
              <div className="text-2xl font-bold text-foreground">{statsLoading ? "..." : stats?.activeNegativations ?? 0}</div>
              <div className="text-xs text-muted-foreground">{statsLoading ? "" : formatCurrency(stats?.activeNegativationsValue ?? 0)}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3">
              <div className="text-sm text-muted-foreground">Protestos Ativos</div>
              <div className="text-2xl font-bold text-foreground">{statsLoading ? "..." : stats?.activeProtests ?? 0}</div>
              <div className="text-xs text-muted-foreground">{statsLoading ? "" : formatCurrency(stats?.activeProtestsValue ?? 0)}</div>
            </CardContent>
          </Card>
          <Card className={pendingRemovalRecords.length > 0 ? "border-destructive" : ""}>
            <CardContent className="pt-4 pb-3">
              <div className="text-sm text-muted-foreground flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 text-destructive" />
                Aguardando Remoção
              </div>
              <div className="text-2xl font-bold text-destructive">{statsLoading ? "..." : stats?.pendingRemoval ?? 0}</div>
              <div className="text-xs text-destructive">Prazo legal ativo</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3">
              <div className="text-sm text-muted-foreground">Notificações Pendentes</div>
              <div className="text-2xl font-bold text-foreground">{statsLoading ? "..." : stats?.pendingNotification ?? 0}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3">
              <div className="text-sm text-muted-foreground">Valor Total Negativado</div>
              <div className="text-2xl font-bold text-foreground">{statsLoading ? "..." : formatCurrency(stats?.totalNegativatedValue ?? 0)}</div>
            </CardContent>
          </Card>
        </div>

        {/* Urgent removal alert */}
        {pendingRemovalRecords.length > 0 && (
          <Card className="border-destructive bg-destructive/5">
            <CardHeader className="pb-3">
              <CardTitle className="text-destructive flex items-center gap-2 text-base">
                <AlertTriangle className="h-5 w-5 animate-pulse" />
                Remoções Urgentes — Prazo Legal Ativo
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">
                A remoção da negativação deve ocorrer em até 5 dias úteis após pagamento (CDC Art. 43).
              </p>
              <div className="space-y-2">
                {pendingRemovalRecords.map((rec) => (
                  <div key={rec.id} className="flex items-center justify-between p-3 bg-background rounded border">
                    <div>
                      <span className="font-medium text-foreground">{rec.negativation_number}</span>
                      <span className="text-sm text-muted-foreground ml-3">
                        Prazo até: {formatDate(rec.removal_deadline)}
                      </span>
                    </div>
                    <Button size="sm" variant="destructive" onClick={() => handleRemove(rec.id)}>
                      Remover Agora
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Tabs */}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="negativations" className="gap-1">
              <Ban className="h-4 w-4" /> Negativações
            </TabsTrigger>
            <TabsTrigger value="protests" className="gap-1">
              <Shield className="h-4 w-4" /> Protestos
            </TabsTrigger>
          </TabsList>

          <TabsContent value="negativations">
            {negLoading ? <LoadingState rows={5} /> : negError ? (
              <ErrorState title="Erro ao carregar negativações" message={String(negError)} onRetry={negRefetch} />
            ) : !negRecords?.length ? (
              <EmptyState icon={Ban} title="Nenhuma negativação" description="Não há registros de negativação." />
            ) : (
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Número</TableHead>
                        <TableHead>Valor</TableHead>
                        <TableHead>Vencimento</TableHead>
                        <TableHead>Dias Atraso</TableHead>
                        <TableHead>Provedor</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Ativada em</TableHead>
                        <TableHead>Expiração</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {negRecords.map((rec) => (
                        <TableRow key={rec.id}>
                          <TableCell className="font-mono text-sm">{rec.negativation_number}</TableCell>
                          <TableCell>{formatCurrency(rec.debt_value)}</TableCell>
                          <TableCell>{formatDate(rec.debt_due_date)}</TableCell>
                          <TableCell>{rec.days_overdue}</TableCell>
                          <TableCell className="capitalize">{rec.provider}</TableCell>
                          <TableCell>
                            <Badge className={statusColors[rec.status] || "bg-muted text-muted-foreground"} variant="outline">
                              {statusLabels[rec.status] || rec.status}
                            </Badge>
                          </TableCell>
                          <TableCell>{formatDate(rec.activated_at)}</TableCell>
                          <TableCell>{formatDate(rec.expiration_date)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </TabsContent>

          <TabsContent value="protests">
            {proLoading ? <LoadingState rows={5} /> : proError ? (
              <ErrorState title="Erro ao carregar protestos" message={String(proError)} onRetry={proRefetch} />
            ) : !proRecords?.length ? (
              <EmptyState icon={Shield} title="Nenhum protesto" description="Não há registros de protesto." />
            ) : (
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Número</TableHead>
                        <TableHead>Valor</TableHead>
                        <TableHead>Cartório</TableHead>
                        <TableHead>Protocolo</TableHead>
                        <TableHead>Intimação</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Custas</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {proRecords.map((rec) => (
                        <TableRow key={rec.id}>
                          <TableCell className="font-mono text-sm">{rec.protest_number}</TableCell>
                          <TableCell>{formatCurrency(rec.debt_value)}</TableCell>
                          <TableCell>{rec.cartorio_name || "—"}</TableCell>
                          <TableCell className="font-mono text-xs">{rec.cartorio_protocol || "—"}</TableCell>
                          <TableCell>{formatDate(rec.intimation_date)}</TableCell>
                          <TableCell>
                            <Badge className={statusColors[rec.status] || "bg-muted text-muted-foreground"} variant="outline">
                              {statusLabels[rec.status] || rec.status}
                            </Badge>
                          </TableCell>
                          <TableCell>{rec.cancellation_costs ? formatCurrency(rec.cancellation_costs) : "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
