import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Search, Shield, AlertTriangle, Activity, Download, ChevronLeft, ChevronRight,
  User, Bot, Cpu, Eye, FileText, ExternalLink
} from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  useAuditLogs, useAuditStats,
  EVENT_CATEGORIES, CRITICALITY_CONFIG, ACTOR_TYPE_LABELS,
  type AuditLog, type AuditFilters
} from "@/hooks/useAuditLogs";

const ACTOR_ICONS: Record<string, typeof User> = { human: User, ai: Bot, system: Cpu };

function CriticalityBadge({ level }: { level: string | null }) {
  const cfg = CRITICALITY_CONFIG[level || "low"] || CRITICALITY_CONFIG.low;
  return <Badge className={`${cfg.color} text-[10px] font-medium`}>{cfg.label}</Badge>;
}

function CategoryBadge({ category }: { category: string | null }) {
  const cat = EVENT_CATEGORIES.find(c => c.id === category);
  return <Badge variant="outline" className="text-[10px]">{cat?.label || category || "—"}</Badge>;
}

function DiffView({ diff }: { diff: Record<string, any> | null }) {
  if (!diff || Object.keys(diff).length === 0) return <p className="text-xs text-muted-foreground">Sem alterações registradas</p>;
  return (
    <div className="space-y-1">
      {Object.entries(diff).map(([key, val]: [string, any]) => (
        <div key={key} className="flex items-start gap-2 text-xs border rounded p-2">
          <span className="font-medium min-w-[120px]">{key}</span>
          <span className="text-red-600 line-through">{JSON.stringify(val?.before ?? val?.old)}</span>
          <span className="text-green-600">{JSON.stringify(val?.after ?? val?.new)}</span>
        </div>
      ))}
    </div>
  );
}

export default function AuditPage() {
  const [filters, setFilters] = useState<AuditFilters>({ page: 0, pageSize: 50 });
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportJustification, setExportJustification] = useState("");

  const { data, isLoading } = useAuditLogs({ ...filters, search: search || undefined });
  const { data: stats } = useAuditStats();
  const logs = data?.logs || [];
  const totalCount = data?.totalCount || 0;
  const totalPages = Math.ceil(totalCount / (filters.pageSize || 50));

  const updateFilter = (key: string, val: string | undefined) => {
    setFilters(prev => ({ ...prev, [key]: val === "all" ? undefined : val, page: 0 }));
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Trilha de Auditoria</h1>
            <p className="text-sm text-muted-foreground mt-1">Registro imutável de todas as ações do sistema</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setExportOpen(true)}>
            <Download className="h-4 w-4 mr-2" /> Exportar
          </Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {[
            { label: "Total (30d)", value: stats?.total ?? "—", icon: Activity },
            { label: "Críticos", value: stats?.critical ?? 0, icon: AlertTriangle, accent: true },
            { label: "Alto nível", value: stats?.high ?? 0, icon: Shield },
            { label: "Falhas", value: stats?.failures ?? 0, icon: AlertTriangle },
            { label: "Exportações", value: stats?.exports ?? 0, icon: Download },
            { label: "Acessos negados", value: stats?.denied ?? 0, icon: Shield },
          ].map((s, i) => (
            <Card key={i} className={s.accent ? "border-destructive/50" : ""}>
              <CardContent className="p-3">
                <div className="flex items-center gap-2">
                  <s.icon className="h-4 w-4 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground">{s.label}</span>
                </div>
                <p className="text-xl font-bold mt-1">{s.value}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 items-end">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar ação, ator, devedor..."
              className="pl-9"
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={e => e.key === "Enter" && setFilters(f => ({ ...f, page: 0 }))}
            />
          </div>
          <Select value={filters.event_category || "all"} onValueChange={v => updateFilter("event_category", v)}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Categoria" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas categorias</SelectItem>
              {EVENT_CATEGORIES.map(c => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filters.criticality || "all"} onValueChange={v => updateFilter("criticality", v)}>
            <SelectTrigger className="w-[140px]"><SelectValue placeholder="Criticidade" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              {Object.entries(CRITICALITY_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filters.actor_type || "all"} onValueChange={v => updateFilter("actor_type", v)}>
            <SelectTrigger className="w-[130px]"><SelectValue placeholder="Ator" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {Object.entries(ACTOR_TYPE_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        {isLoading ? (
          <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : logs.length === 0 ? (
          <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhum registro de auditoria encontrado</CardContent></Card>
        ) : (
          <>
            <div className="border rounded-lg">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[150px]">Data/Hora</TableHead>
                    <TableHead className="w-[80px]">Nível</TableHead>
                    <TableHead className="w-[120px]">Categoria</TableHead>
                    <TableHead>Evento</TableHead>
                    <TableHead className="w-[150px]">Ator</TableHead>
                    <TableHead className="w-[120px]">Caso</TableHead>
                    <TableHead className="w-[50px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map(log => {
                    const ActorIcon = ACTOR_ICONS[log.actor_type || "system"] || Cpu;
                    return (
                      <TableRow key={log.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setSelected(log)}>
                        <TableCell className="text-xs text-muted-foreground">
                          {format(new Date(log.occurred_at || log.created_at), "dd/MM/yy HH:mm", { locale: ptBR })}
                        </TableCell>
                        <TableCell><CriticalityBadge level={log.criticality} /></TableCell>
                        <TableCell><CategoryBadge category={log.event_category} /></TableCell>
                        <TableCell>
                          <span className="text-sm">{log.event_label || log.action}</span>
                          {log.action_description && (
                            <p className="text-xs text-muted-foreground truncate max-w-[300px]">{log.action_description}</p>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1.5">
                            <ActorIcon className="h-3 w-3 text-muted-foreground" />
                            <span className="text-xs">{log.actor_name || "—"}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">{log.case_number || "—"}</TableCell>
                        <TableCell><Eye className="h-3.5 w-3.5 text-muted-foreground" /></TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between">
              <p className="text-xs text-muted-foreground">
                {totalCount} registros — Página {(filters.page || 0) + 1} de {totalPages || 1}
              </p>
              <div className="flex gap-1">
                <Button variant="outline" size="icon" className="h-8 w-8" disabled={(filters.page || 0) === 0}
                  onClick={() => setFilters(f => ({ ...f, page: (f.page || 0) - 1 }))}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="outline" size="icon" className="h-8 w-8" disabled={(filters.page || 0) >= totalPages - 1}
                  onClick={() => setFilters(f => ({ ...f, page: (f.page || 0) + 1 }))}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </>
        )}

        {/* Detail modal */}
        <Dialog open={!!selected} onOpenChange={() => setSelected(null)}>
          <DialogContent className="max-w-2xl max-h-[85vh]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileText className="h-5 w-5" />
                {selected?.log_number || "Detalhe do Evento"}
              </DialogTitle>
              <DialogDescription>Registro de auditoria imutável</DialogDescription>
            </DialogHeader>
            {selected && (
              <ScrollArea className="max-h-[65vh]">
                <div className="space-y-4 pr-3">
                  {/* Meta */}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase">Timestamp</p>
                      <p className="text-sm">{format(new Date(selected.occurred_at || selected.created_at), "dd/MM/yyyy HH:mm:ss", { locale: ptBR })}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase">Fonte</p>
                      <p className="text-sm">{selected.source || "—"}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase">Criticidade</p>
                      <CriticalityBadge level={selected.criticality} />
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground uppercase">Categoria</p>
                      <CategoryBadge category={selected.event_category} />
                    </div>
                  </div>

                  {/* Actor */}
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-xs">Ator</CardTitle></CardHeader>
                    <CardContent className="grid grid-cols-2 gap-2 text-sm">
                      <div><span className="text-muted-foreground text-xs">Nome:</span> {selected.actor_name}</div>
                      <div><span className="text-muted-foreground text-xs">Tipo:</span> {ACTOR_TYPE_LABELS[selected.actor_type || "system"]}</div>
                      {selected.actor_profile && <div><span className="text-muted-foreground text-xs">Perfil:</span> {selected.actor_profile}</div>}
                      {selected.ip_address && <div><span className="text-muted-foreground text-xs">IP:</span> {selected.ip_address}</div>}
                    </CardContent>
                  </Card>

                  {/* Description */}
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-xs">Descrição da Ação</CardTitle></CardHeader>
                    <CardContent><p className="text-sm">{selected.action_description || selected.action}</p></CardContent>
                  </Card>

                  {/* Links */}
                  {(selected.case_id || selected.debtor_name) && (
                    <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-xs">Vínculos</CardTitle></CardHeader>
                      <CardContent className="grid grid-cols-2 gap-2 text-sm">
                        {selected.case_number && <div>Caso: <span className="font-medium">{selected.case_number}</span></div>}
                        {selected.debtor_name && <div>Devedor: <span className="font-medium">{selected.debtor_name}</span></div>}
                        {selected.wallet_name && <div>Carteira: <span className="font-medium">{selected.wallet_name}</span></div>}
                        {selected.target_entity_label && <div>Entidade: <span className="font-medium">{selected.target_entity_label}</span></div>}
                      </CardContent>
                    </Card>
                  )}

                  {/* Diff */}
                  {(selected.diff || selected.before_state || selected.after_state) && (
                    <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-xs">Alterações (Before → After)</CardTitle></CardHeader>
                      <CardContent>
                        <DiffView diff={selected.diff as Record<string, any> | null} />
                      </CardContent>
                    </Card>
                  )}

                  {/* Context */}
                  {selected.context && Object.keys(selected.context).length > 0 && (
                    <Card>
                      <CardHeader className="pb-2"><CardTitle className="text-xs">Contexto Adicional</CardTitle></CardHeader>
                      <CardContent>
                        <pre className="text-xs bg-muted p-2 rounded overflow-auto max-h-[200px]">
                          {JSON.stringify(selected.context, null, 2)}
                        </pre>
                      </CardContent>
                    </Card>
                  )}
                </div>
              </ScrollArea>
            )}
          </DialogContent>
        </Dialog>

        {/* Export modal */}
        <Dialog open={exportOpen} onOpenChange={setExportOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Exportar Auditoria</DialogTitle>
              <DialogDescription>Esta exportação será registrada na trilha de auditoria</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Filtros aplicados exportarão até 10.000 registros em CSV.
              </p>
              <Textarea
                placeholder="Justificativa para exportação (obrigatório)..."
                value={exportJustification}
                onChange={e => setExportJustification(e.target.value)}
                className="min-h-[80px]"
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setExportOpen(false)}>Cancelar</Button>
              <Button disabled={exportJustification.length < 10}>
                <Download className="h-4 w-4 mr-2" /> Exportar CSV
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
