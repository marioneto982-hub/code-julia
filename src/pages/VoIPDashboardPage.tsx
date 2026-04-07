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
import {
  Phone, PhoneCall, PhoneOff, PhoneMissed, Clock, Users, TrendingUp,
  Play, FileText, Inbox,
} from "lucide-react";
import { useCallHistory, useCallStats, useDialingQueues } from "@/hooks/useVoIP";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

const callStatusLabels: Record<string, string> = {
  initiated: "Iniciando",
  ringing: "Chamando",
  in_progress: "Em andamento",
  completed: "Completada",
  no_answer: "Não atendeu",
  busy: "Ocupado",
  failed: "Falhou",
  cancelled: "Cancelada",
  voicemail: "Caixa postal",
};

const callStatusColors: Record<string, string> = {
  completed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200",
  in_progress: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200",
  no_answer: "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
  busy: "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200",
  failed: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
  ringing: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200",
  initiated: "bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200",
  voicemail: "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200",
  cancelled: "bg-gray-100 text-gray-500",
};

const sentimentColors: Record<string, string> = {
  positive: "text-emerald-600",
  neutral: "text-gray-500",
  negative: "text-red-600",
  hostile: "text-red-800",
};

function formatDuration(seconds: number | null): string {
  if (!seconds) return "-";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function maskPhone(phone: string): string {
  if (phone.length < 8) return phone;
  return phone.slice(0, -4).replace(/\d/g, "*") + phone.slice(-4);
}

export default function VoIPDashboardPage() {
  const [tab, setTab] = useState("calls");
  const { data: calls, isLoading: callsLoading, error: callsError, refetch: refetchCalls } = useCallHistory();
  const { data: stats } = useCallStats();
  const { data: queues, isLoading: queuesLoading } = useDialingQueues();

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">VoIP e Discagem</h1>
            <p className="text-muted-foreground">Histórico de chamadas, filas de discagem e analytics</p>
          </div>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <Card>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center gap-2">
                <Phone className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Chamadas hoje</span>
              </div>
              <p className="text-2xl font-bold mt-1">{stats?.totalToday || 0}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center gap-2">
                <PhoneCall className="h-4 w-4 text-emerald-500" />
                <span className="text-sm text-muted-foreground">Atendidas</span>
              </div>
              <p className="text-2xl font-bold mt-1">{stats?.answeredToday || 0}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center gap-2">
                <PhoneMissed className="h-4 w-4 text-amber-500" />
                <span className="text-sm text-muted-foreground">Sem resposta</span>
              </div>
              <p className="text-2xl font-bold mt-1">{stats?.noAnswerToday || 0}</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-blue-500" />
                <span className="text-sm text-muted-foreground">Taxa atendimento</span>
              </div>
              <p className="text-2xl font-bold mt-1">{stats?.answerRate || 0}%</p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Duração média</span>
              </div>
              <p className="text-2xl font-bold mt-1">{formatDuration(stats?.avgDurationSeconds || 0)}</p>
            </CardContent>
          </Card>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="calls">Histórico de Chamadas</TabsTrigger>
            <TabsTrigger value="queues">Filas de Discagem</TabsTrigger>
          </TabsList>

          <TabsContent value="calls" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Chamadas Recentes</CardTitle>
              </CardHeader>
              <CardContent>
                {callsLoading ? (
                  <LoadingState rows={8} />
                ) : callsError ? (
                  <ErrorState title="Erro ao carregar chamadas" message="Tente novamente" onRetry={refetchCalls} />
                ) : !calls || calls.length === 0 ? (
                  <EmptyState icon={Phone} title="Nenhuma chamada registrada" description="As chamadas realizadas aparecerão aqui" />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data/Hora</TableHead>
                        <TableHead>Destino</TableHead>
                        <TableHead>Duração</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Resultado</TableHead>
                        <TableHead>Sentimento IA</TableHead>
                        <TableHead>Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {calls.map((call) => {
                        const sentiment = call.sentiment_analysis as Record<string, string> | null;
                        return (
                          <TableRow key={call.id}>
                            <TableCell className="text-sm">
                              {format(new Date(call.started_at), "dd/MM/yy HH:mm", { locale: ptBR })}
                            </TableCell>
                            <TableCell className="font-mono text-sm">{maskPhone(call.to_number)}</TableCell>
                            <TableCell>{formatDuration(call.duration_seconds)}</TableCell>
                            <TableCell>
                              <Badge className={callStatusColors[call.call_status] || ""} variant="outline">
                                {callStatusLabels[call.call_status] || call.call_status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-sm">{call.post_call_result || "-"}</TableCell>
                            <TableCell>
                              {sentiment?.sentiment ? (
                                <span className={`text-sm font-medium ${sentimentColors[sentiment.sentiment] || ""}`}>
                                  {sentiment.sentiment}
                                </span>
                              ) : (
                                <span className="text-muted-foreground text-sm">-</span>
                              )}
                            </TableCell>
                            <TableCell>
                              <div className="flex gap-1">
                                {call.recording_path && (
                                  <Button variant="ghost" size="sm" title="Ouvir gravação">
                                    <Play className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                                {call.transcription_text && (
                                  <Button variant="ghost" size="sm" title="Ver transcrição">
                                    <FileText className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="queues" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Filas de Discagem</CardTitle>
              </CardHeader>
              <CardContent>
                {queuesLoading ? (
                  <LoadingState rows={5} />
                ) : !queues || queues.length === 0 ? (
                  <EmptyState icon={Users} title="Nenhuma fila criada" description="Crie uma fila de discagem para iniciar campanhas" />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Nome</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Total</TableHead>
                        <TableHead>Ligados</TableHead>
                        <TableHead>Atendidos</TableHead>
                        <TableHead>Taxa</TableHead>
                        <TableHead>Criada em</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {queues.map((q) => (
                        <TableRow key={q.id}>
                          <TableCell className="font-medium">{q.name}</TableCell>
                          <TableCell>
                            <Badge variant={q.status === "active" ? "default" : "secondary"}>
                              {q.status === "active" ? "Ativa" : q.status === "paused" ? "Pausada" : "Concluída"}
                            </Badge>
                          </TableCell>
                          <TableCell>{q.total_cases}</TableCell>
                          <TableCell>{q.called_count}</TableCell>
                          <TableCell>{q.answered_count}</TableCell>
                          <TableCell>
                            {q.called_count > 0
                              ? `${Math.round((q.answered_count / q.called_count) * 100)}%`
                              : "-"}
                          </TableCell>
                          <TableCell className="text-sm">
                            {format(new Date(q.created_at), "dd/MM/yy HH:mm", { locale: ptBR })}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
