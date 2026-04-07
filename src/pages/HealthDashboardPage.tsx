import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useHealthDashboard } from "@/hooks/useHealthDashboard";
import { RefreshCw, Activity, Database, Shield, Server, Clock, AlertTriangle, CheckCircle2, XCircle, HelpCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { format, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { variant: "default" | "secondary" | "destructive" | "outline"; icon: React.ReactNode; label: string }> = {
    healthy: { variant: "default", icon: <CheckCircle2 className="h-3 w-3" />, label: "Saudável" },
    degraded: { variant: "secondary", icon: <AlertTriangle className="h-3 w-3" />, label: "Degradado" },
    failed: { variant: "destructive", icon: <XCircle className="h-3 w-3" />, label: "Falhou" },
    unknown: { variant: "outline", icon: <HelpCircle className="h-3 w-3" />, label: "Desconhecido" },
    active: { variant: "default", icon: <CheckCircle2 className="h-3 w-3" />, label: "Ativo" },
    deprecated: { variant: "secondary", icon: <AlertTriangle className="h-3 w-3" />, label: "Depreciado" },
    sunset: { variant: "destructive", icon: <XCircle className="h-3 w-3" />, label: "Desativado" },
    success: { variant: "default", icon: <CheckCircle2 className="h-3 w-3" />, label: "Sucesso" },
    verifying: { variant: "secondary", icon: <Clock className="h-3 w-3" />, label: "Verificando" },
    verified: { variant: "default", icon: <CheckCircle2 className="h-3 w-3" />, label: "Verificado" },
  };
  const config = map[status] || map.unknown;
  return (
    <Badge variant={config.variant} className="gap-1 text-xs">
      {config.icon} {config.label}
    </Badge>
  );
}

function formatTime(date: string | null) {
  if (!date) return "—";
  try {
    return formatDistanceToNow(new Date(date), { addSuffix: true, locale: ptBR });
  } catch {
    return "—";
  }
}

export default function HealthDashboardPage() {
  const { cronJobs, apiVersions, backupLogs, isLoading, refresh } = useHealthDashboard();

  const healthyCount = cronJobs.filter(j => j.status === "healthy").length;
  const degradedCount = cronJobs.filter(j => j.status === "degraded").length;
  const failedCount = cronJobs.filter(j => j.status === "failed").length;
  const unknownCount = cronJobs.filter(j => j.status === "unknown").length;

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">Saúde do Sistema</h1>
            <p className="text-sm text-muted-foreground mt-0.5">Monitoramento de infraestrutura, cron jobs e backups</p>
          </div>
          <Button variant="outline" size="sm" onClick={refresh} className="gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" /> Atualizar
          </Button>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <CheckCircle2 className="h-4 w-4 text-success" />
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Saudáveis</span>
              </div>
              <p className="text-2xl font-semibold text-foreground">{isLoading ? <Skeleton className="h-8 w-12" /> : healthyCount}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <AlertTriangle className="h-4 w-4 text-warning" />
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Degradados</span>
              </div>
              <p className="text-2xl font-semibold text-foreground">{isLoading ? <Skeleton className="h-8 w-12" /> : degradedCount}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <XCircle className="h-4 w-4 text-destructive" />
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Falharam</span>
              </div>
              <p className="text-2xl font-semibold text-foreground">{isLoading ? <Skeleton className="h-8 w-12" /> : failedCount}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-1">
                <HelpCircle className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Desconhecidos</span>
              </div>
              <p className="text-2xl font-semibold text-foreground">{isLoading ? <Skeleton className="h-8 w-12" /> : unknownCount}</p>
            </CardContent>
          </Card>
        </div>

        {/* Cron Jobs Table */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-md font-medium flex items-center gap-2">
              <Activity className="h-4 w-4" /> Cron Jobs
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs uppercase">Job</TableHead>
                    <TableHead className="text-xs uppercase">Status</TableHead>
                    <TableHead className="text-xs uppercase">Último Sucesso</TableHead>
                    <TableHead className="text-xs uppercase">Última Falha</TableHead>
                    <TableHead className="text-xs uppercase text-right">Falhas</TableHead>
                    <TableHead className="text-xs uppercase text-right">Execuções</TableHead>
                    <TableHead className="text-xs uppercase">Intervalo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cronJobs.map(job => (
                    <TableRow key={job.id} className={job.status === "failed" ? "bg-destructive/5" : ""}>
                      <TableCell className="font-mono text-sm">{job.job_name}</TableCell>
                      <TableCell><StatusBadge status={job.status} /></TableCell>
                      <TableCell className="text-sm text-muted-foreground">{formatTime(job.last_success_at)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{formatTime(job.last_failure_at)}</TableCell>
                      <TableCell className="text-sm text-right font-mono">
                        {job.consecutive_failures > 0 ? (
                          <span className="text-destructive font-medium">{job.consecutive_failures}</span>
                        ) : "0"}
                      </TableCell>
                      <TableCell className="text-sm text-right font-mono">{job.total_runs}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {job.expected_interval_minutes >= 1440 
                          ? `${Math.round(job.expected_interval_minutes / 1440)}d`
                          : `${job.expected_interval_minutes}min`}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* DR & API versions side by side */}
        <div className="grid md:grid-cols-2 gap-4">
          {/* Disaster Recovery */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-md font-medium flex items-center gap-2">
                <Database className="h-4 w-4" /> Backup & Disaster Recovery
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="space-y-3">
                  {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
                </div>
              ) : backupLogs.length === 0 ? (
                <div className="text-center py-8">
                  <Database className="h-8 w-8 mx-auto text-muted-foreground/40 mb-2" />
                  <p className="text-sm text-muted-foreground">Nenhum backup registrado</p>
                  <p className="text-xs text-muted-foreground mt-1">Backups serão registrados automaticamente</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {backupLogs.map(log => (
                    <div key={log.id} className="flex items-center justify-between py-2 border-b border-border last:border-0">
                      <div>
                        <p className="text-sm font-medium">{log.backup_type}</p>
                        <p className="text-xs text-muted-foreground">{formatTime(log.created_at)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {log.backup_size_mb && <span className="text-xs text-muted-foreground">{log.backup_size_mb} MB</span>}
                        <StatusBadge status={log.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* DR Policy Info */}
              <div className="mt-4 pt-4 border-t border-border space-y-2">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Política de DR</p>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <span className="text-muted-foreground">RTO:</span>{" "}
                    <span className="font-medium">4 horas</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">RPO:</span>{" "}
                    <span className="font-medium">24 horas</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Retenção operacional:</span>{" "}
                    <span className="font-medium">60 meses</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Retenção audit crítico:</span>{" "}
                    <span className="font-medium">Permanente</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* API Versions */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-md font-medium flex items-center gap-2">
                <Server className="h-4 w-4" /> Versões da API
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="space-y-3">
                  {[...Array(2)].map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
                </div>
              ) : apiVersions.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">Nenhuma versão registrada</p>
              ) : (
                <div className="space-y-3">
                  {apiVersions.map(v => (
                    <div key={v.id} className="py-2 border-b border-border last:border-0">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-sm font-medium">v{v.version}</span>
                        <StatusBadge status={v.status} />
                      </div>
                      {v.changelog && <p className="text-xs text-muted-foreground mt-1">{v.changelog}</p>}
                      {v.deprecated_at && (
                        <p className="text-xs text-warning mt-1">
                          Depreciado {formatTime(v.deprecated_at)}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Versioning policy */}
              <div className="mt-4 pt-4 border-t border-border space-y-1">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Política de Versionamento</p>
                <ul className="text-xs text-muted-foreground space-y-0.5">
                  <li>• Campo opcional novo: mesma versão</li>
                  <li>• Campo obrigatório novo: versão minor + 30d aviso</li>
                  <li>• Remoção de campo: versão major + 90d deprecation</li>
                </ul>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Rate Limiting Info Card */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-md font-medium flex items-center gap-2">
              <Shield className="h-4 w-4" /> Rate Limiting & Idempotency
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Limites por Operação</p>
                <div className="space-y-1.5 text-sm">
                  {[
                    ["send-message", "100/hora por usuário"],
                    ["issue-boleto", "50/hora por usuário"],
                    ["enrich-debtor", "500/dia por empresa"],
                    ["generate-report", "10/hora por usuário"],
                    ["login", "10/15min por IP"],
                    ["import-batch", "5 simultâneas/empresa"],
                    ["api-import", "1.000/hora por API key"],
                  ].map(([op, limit]) => (
                    <div key={op} className="flex justify-between">
                      <span className="font-mono text-xs text-muted-foreground">{op}</span>
                      <span className="text-xs">{limit}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">Operações com Idempotency Key</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "issue-boleto", "formalize-agreement", "register-payment",
                    "create-proposal", "register-promise", "send-message",
                    "generate-document", "rollback-import-batch",
                  ].map(op => (
                    <Badge key={op} variant="outline" className="font-mono text-xs">{op}</Badge>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mt-3">
                  Idempotency keys expiram em 24h. Retry com a mesma key retorna resultado cacheado.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
