import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useConversationErrors, useErrorStats, getErrorLabel, useMarkErrorRead } from "@/hooks/useConversationErrors";
import { useNavigate } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AlertTriangle, CheckCircle2, Eye, ExternalLink, Bot, ShieldAlert, MessageSquareWarning, RotateCcw, FileText } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

const ERROR_TYPES = [
  { value: "all", label: "Todos os tipos" },
  { value: "ERRO_DUPLA_PERGUNTA", label: "Duas perguntas" },
  { value: "ERRO_PALAVRA_PROIBIDA", label: "Palavra proibida" },
  { value: "ERRO_ESCALADA_INDEVIDA", label: "Escalada indevida" },
  { value: "ERRO_REPETICAO_FASE", label: "Repetição de fase" },
  { value: "ERRO_MENSAGEM_LONGA", label: "Mensagem longa" },
  { value: "ERRO_FALLBACK", label: "Fallback" },
];

const PHASES = [
  { value: "all", label: "Todas as fases" },
  { value: "1", label: "Fase 1 - Abordagem" },
  { value: "2", label: "Fase 2 - Identidade" },
  { value: "3", label: "Fase 3 - Dívida" },
  { value: "4", label: "Fase 4 - Negociação" },
  { value: "5", label: "Fase 5 - Fechamento" },
];

export default function ConversationErrorsPage() {
  const [tipoErro, setTipoErro] = useState("all");
  const [faseAtual, setFaseAtual] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const navigate = useNavigate();
  const markRead = useMarkErrorRead();

  const filters: any = {};
  if (tipoErro !== "all") filters.tipo_erro = tipoErro;
  if (faseAtual !== "all") filters.fase_atual = parseInt(faseAtual);
  if (statusFilter === "corrigido") filters.autocorrigido = true;
  if (statusFilter === "pendente") filters.autocorrigido = false;

  const { data: errors = [], isLoading } = useConversationErrors(filters);
  const { data: stats, isLoading: loadingStats } = useErrorStats();

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Erros da Julia</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Monitoramento de erros detectados nas conversas da IA</p>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Card className="metric-card">
            <CardContent className="p-0">
              <p className="section-label mb-2">Erros Hoje</p>
              {loadingStats ? <Skeleton className="h-8 w-16" /> : (
                <p className="text-2xl font-semibold">{stats?.total || 0}</p>
              )}
            </CardContent>
          </Card>
          <Card className="metric-card">
            <CardContent className="p-0">
              <p className="section-label mb-2">Autocorrigidos</p>
              {loadingStats ? <Skeleton className="h-8 w-16" /> : (
                <p className="text-2xl font-semibold text-[hsl(var(--color-success-700))]">{stats?.autocorrigido || 0}</p>
              )}
            </CardContent>
          </Card>
          <Card className="metric-card">
            <CardContent className="p-0">
              <p className="section-label mb-2">Requer Humano</p>
              {loadingStats ? <Skeleton className="h-8 w-16" /> : (
                <p className="text-2xl font-semibold text-destructive">{stats?.requer_humano || 0}</p>
              )}
            </CardContent>
          </Card>
          <Card className="metric-card">
            <CardContent className="p-0">
              <p className="section-label mb-2">Taxa Autocorreção</p>
              {loadingStats ? <Skeleton className="h-8 w-16" /> : (
                <p className={`text-2xl font-semibold ${
                  (stats?.rate || 0) >= 85 ? 'text-[hsl(var(--color-success-700))]' :
                  (stats?.rate || 0) >= 50 ? 'text-[hsl(var(--color-warning-700))]' :
                  'text-destructive'
                }`}>{(stats?.rate || 0).toFixed(0)}%</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3">
          <Select value={tipoErro} onValueChange={setTipoErro}>
            <SelectTrigger className="w-48 h-8 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {ERROR_TYPES.map(t => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={faseAtual} onValueChange={setFaseAtual}>
            <SelectTrigger className="w-48 h-8 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PHASES.map(p => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-48 h-8 text-sm"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os status</SelectItem>
              <SelectItem value="corrigido">Corrigidos</SelectItem>
              <SelectItem value="pendente">Pendentes</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Errors Table */}
        <Card className="overflow-hidden">
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-6 space-y-3">
                {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}
              </div>
            ) : errors.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                <Bot className="h-8 w-8 mx-auto mb-3 opacity-30" />
                <p className="text-sm">Nenhum erro encontrado com os filtros selecionados</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Devedor</th>
                      <th>Tipo</th>
                      <th>Fase</th>
                      <th>Mensagem Original</th>
                      <th>Mensagem Corrigida</th>
                      <th>Status</th>
                      <th>Quando</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {errors.map((err) => (
                      <tr key={err.id}>
                        <td className="font-medium">{err.devedor_nome || "—"}</td>
                        <td>
                          <Badge variant="outline" className="text-2xs">
                            {getErrorLabel(err.tipo_erro)}
                          </Badge>
                        </td>
                        <td className="tabular-nums">{err.fase_atual || "—"}</td>
                        <td className="max-w-[200px]">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-sm truncate block cursor-help">
                                {err.mensagem_original?.substring(0, 50) || "—"}
                                {(err.mensagem_original?.length || 0) > 50 && "..."}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-md">
                              <p className="text-xs whitespace-pre-wrap">{err.mensagem_original}</p>
                            </TooltipContent>
                          </Tooltip>
                        </td>
                        <td className="max-w-[200px]">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span className="text-sm truncate block cursor-help text-[hsl(var(--color-success-700))]">
                                {err.mensagem_corrigida?.substring(0, 50) || "—"}
                                {(err.mensagem_corrigida?.length || 0) > 50 && "..."}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent className="max-w-md">
                              <p className="text-xs whitespace-pre-wrap">{err.mensagem_corrigida}</p>
                            </TooltipContent>
                          </Tooltip>
                        </td>
                        <td>
                          {err.autocorrigido ? (
                            <span className="flex items-center gap-1 text-2xs text-[hsl(var(--color-success-600))]">
                              <CheckCircle2 className="h-3 w-3" /> Corrigido
                            </span>
                          ) : err.requer_humano ? (
                            <span className="flex items-center gap-1 text-2xs text-destructive">
                              <AlertTriangle className="h-3 w-3" /> Atenção
                            </span>
                          ) : (
                            <span className="text-2xs text-muted-foreground">Não corrigido</span>
                          )}
                        </td>
                        <td className="text-2xs text-muted-foreground whitespace-nowrap">
                          {formatDistanceToNow(new Date(err.created_at), { addSuffix: true, locale: ptBR })}
                        </td>
                        <td>
                          <div className="flex gap-1">
                            {!err.visualizado && err.requer_humano && (
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => markRead.mutate(err.id)}>
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <Button
                              variant="ghost" size="icon" className="h-7 w-7"
                              onClick={() => navigate(`/inbox?case=${err.caso_id}`)}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
