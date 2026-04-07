import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useIntegrationLogs,
  useIntegrationStats,
  INTEGRATION_TYPES,
  LOG_STATUS_CONFIG,
  type IntegrationLog,
  type IntegrationType,
} from "@/hooks/useIntegrations";
import {
  Activity, CheckCircle2, XCircle, Clock, AlertTriangle,
  ChevronLeft, ChevronRight, Search,
} from "lucide-react";

export default function IntegrationLogsPage() {
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [selectedLog, setSelectedLog] = useState<IntegrationLog | null>(null);

  const { data: stats, isLoading: statsLoading } = useIntegrationStats();
  const { data: logsData, isLoading: logsLoading } = useIntegrationLogs({
    page,
    per_page: 50,
    integration_type: typeFilter !== "all" ? typeFilter : undefined,
    status: statusFilter !== "all" ? statusFilter : undefined,
    search: search || undefined,
  });

  const logs = logsData?.logs || [];
  const total = logsData?.total || 0;
  const totalPages = Math.ceil(total / 50);

  return (
    <AppLayout>
      <div className="space-y-6 p-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Logs de Integração</h1>
          <p className="text-muted-foreground">Monitoramento de chamadas a provedores externos.</p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
          {statsLoading ? (
            Array.from({ length: 7 }).map((_, i) => <Skeleton key={i} className="h-20" />)
          ) : (
            <>
              <Card><CardContent className="p-3 text-center">
                <Activity className="h-4 w-4 mx-auto mb-1 text-muted-foreground" />
                <div className="text-xl font-bold">{stats?.total || 0}</div>
                <div className="text-xs text-muted-foreground">Total (24h)</div>
              </CardContent></Card>
              <Card><CardContent className="p-3 text-center">
                <CheckCircle2 className="h-4 w-4 mx-auto mb-1 text-green-600" />
                <div className="text-xl font-bold text-green-700">{stats?.success_rate || 0}%</div>
                <div className="text-xs text-muted-foreground">Taxa Sucesso</div>
              </CardContent></Card>
              <Card><CardContent className="p-3 text-center">
                <CheckCircle2 className="h-4 w-4 mx-auto mb-1 text-green-600" />
                <div className="text-xl font-bold">{stats?.success || 0}</div>
                <div className="text-xs text-muted-foreground">Sucesso</div>
              </CardContent></Card>
              <Card><CardContent className="p-3 text-center">
                <XCircle className="h-4 w-4 mx-auto mb-1 text-destructive" />
                <div className="text-xl font-bold text-destructive">{stats?.failed || 0}</div>
                <div className="text-xs text-muted-foreground">Falhas</div>
              </CardContent></Card>
              <Card><CardContent className="p-3 text-center">
                <Clock className="h-4 w-4 mx-auto mb-1 text-blue-600" />
                <div className="text-xl font-bold">{stats?.retrying || 0}</div>
                <div className="text-xs text-muted-foreground">Retentando</div>
              </CardContent></Card>
              <Card><CardContent className="p-3 text-center">
                <AlertTriangle className="h-4 w-4 mx-auto mb-1 text-red-600" />
                <div className="text-xl font-bold text-red-700">{stats?.circuit_breakers_open || 0}</div>
                <div className="text-xs text-muted-foreground">CBs Abertos</div>
              </CardContent></Card>
              <Card><CardContent className="p-3 text-center">
                <div className="text-xl font-bold">{stats?.mock || 0} / {stats?.real || 0}</div>
                <div className="text-xs text-muted-foreground">Mock / Real</div>
              </CardContent></Card>
            </>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por número, método, erro..."
              className="pl-9"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>
          <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[200px]"><SelectValue placeholder="Tipo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              {(Object.keys(INTEGRATION_TYPES) as IntegrationType[]).map((t) => (
                <SelectItem key={t} value={t}>{INTEGRATION_TYPES[t].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {Object.entries(LOG_STATUS_CONFIG).map(([k, v]) => (
                <SelectItem key={k} value={k}>{v.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        <Card>
          <CardHeader className="py-3 px-4">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              {total} registros encontrados
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {logsLoading ? (
              <div className="p-6 space-y-2">
                {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="h-10" />)}
              </div>
            ) : logs.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground">
                Nenhum log de integração encontrado.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[140px]">Timestamp</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Adaptador</TableHead>
                    <TableHead>Método</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Duração</TableHead>
                    <TableHead className="text-right">Retries</TableHead>
                    <TableHead>Erro</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => {
                    const sc = LOG_STATUS_CONFIG[log.status] || LOG_STATUS_CONFIG.failed;
                    return (
                      <TableRow
                        key={log.id}
                        className="cursor-pointer"
                        onClick={() => setSelectedLog(log)}
                      >
                        <TableCell className="text-xs font-mono">
                          {new Date(log.occurred_at).toLocaleString("pt-BR", {
                            day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
                          })}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-xs">
                            {INTEGRATION_TYPES[log.integration_type as IntegrationType]?.label || log.integration_type}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm">
                          {log.adapter_used}
                          {log.is_mock && <Badge variant="secondary" className="ml-1 text-[10px]">mock</Badge>}
                        </TableCell>
                        <TableCell className="text-sm font-mono">{log.method_called}</TableCell>
                        <TableCell><Badge className={sc.color}>{sc.label}</Badge></TableCell>
                        <TableCell className="text-right text-sm">{log.duration_ms ?? "-"}ms</TableCell>
                        <TableCell className="text-right text-sm">{log.retry_count}/{log.max_retries}</TableCell>
                        <TableCell className="text-xs text-destructive max-w-[200px] truncate">
                          {log.error_message || "-"}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              Página {page} de {totalPages}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* Detail Dialog */}
        <Dialog open={!!selectedLog} onOpenChange={() => setSelectedLog(null)}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Log {selectedLog?.log_number}</DialogTitle>
            </DialogHeader>
            {selectedLog && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <span className="text-muted-foreground">Tipo:</span>{" "}
                    {INTEGRATION_TYPES[selectedLog.integration_type as IntegrationType]?.label || selectedLog.integration_type}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Adaptador:</span>{" "}
                    {selectedLog.adapter_used} {selectedLog.is_mock && "(mock)"}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Método:</span>{" "}
                    <code className="text-xs">{selectedLog.method_called}</code>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Status:</span>{" "}
                    <Badge className={LOG_STATUS_CONFIG[selectedLog.status]?.color}>
                      {LOG_STATUS_CONFIG[selectedLog.status]?.label}
                    </Badge>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Duração:</span>{" "}
                    {selectedLog.duration_ms ?? "-"}ms
                  </div>
                  <div>
                    <span className="text-muted-foreground">Retries:</span>{" "}
                    {selectedLog.retry_count} / {selectedLog.max_retries}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Acionado por:</span>{" "}
                    {selectedLog.triggered_by_type}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Timestamp:</span>{" "}
                    {new Date(selectedLog.occurred_at).toLocaleString("pt-BR")}
                  </div>
                </div>

                {selectedLog.error_message && (
                  <div className="bg-destructive/5 border border-destructive/20 rounded-md p-3">
                    <div className="text-sm font-medium text-destructive mb-1">Erro</div>
                    <div className="text-sm">{selectedLog.error_message}</div>
                    {selectedLog.error_category && (
                      <Badge variant="outline" className="mt-1 text-xs">{selectedLog.error_category}</Badge>
                    )}
                  </div>
                )}

                {selectedLog.request_payload && (
                  <div>
                    <div className="text-sm font-medium mb-1">Request Payload</div>
                    <pre className="bg-muted rounded-md p-3 text-xs overflow-x-auto max-h-40">
                      {JSON.stringify(selectedLog.request_payload, null, 2)}
                    </pre>
                  </div>
                )}

                {selectedLog.response_payload && (
                  <div>
                    <div className="text-sm font-medium mb-1">Response Payload</div>
                    <pre className="bg-muted rounded-md p-3 text-xs overflow-x-auto max-h-40">
                      {JSON.stringify(selectedLog.response_payload, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
