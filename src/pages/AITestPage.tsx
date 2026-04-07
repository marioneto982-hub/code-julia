import { useState, useRef, useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Bot, Send, StopCircle, User, AlertTriangle, CheckCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface CaseOption {
  id: string;
  debtor_name: string;
  total_debt: number;
  stage: string;
}

interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
  classification?: {
    intent: string;
    sentiment: string;
    confidence: number;
  };
  handoff?: boolean;
  trigger?: string;
  turn?: number;
  timestamp: Date;
}

interface SessionSummary {
  conversation_summary: string;
  detected_objections: any[];
  perceived_tone: any;
  best_next_action: string;
  risk_alerts: any[];
}

const INTENT_LABELS: Record<string, string> = {
  payment_intent_high: "Intenção de pagamento alta",
  payment_intent_medium: "Intenção de pagamento média",
  payment_intent_low: "Intenção de pagamento baixa",
  no_intent: "Sem intenção de pagamento",
  debt_denial: "Negação da dívida",
  value_contestation: "Contestação de valor",
  negotiation_request: "Pedido de negociação",
  out_of_policy_request: "Pedido fora da política",
  legal_threat: "Ameaça jurídica",
  human_request: "Pedido de humano",
  irritation: "Irritação",
  evasion: "Evasão",
  unclear: "Incerto",
};

const SENTIMENT_COLORS: Record<string, string> = {
  positive: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
  neutral: "bg-muted text-muted-foreground border-border",
  negative: "bg-orange-500/20 text-orange-400 border-orange-500/30",
  hostile: "bg-destructive/20 text-destructive border-destructive/30",
  distressed: "bg-yellow-500/20 text-yellow-400 border-yellow-500/30",
};

export default function AITestPage() {
  const { tenantId } = useAuth();
  const [cases, setCases] = useState<CaseOption[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [sessionActive, setSessionActive] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [loadingCases, setLoadingCases] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadCases();
  }, [tenantId]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const loadCases = async () => {
    if (!tenantId) return;
    setLoadingCases(true);
    const { data } = await supabase
      .from("collection_cases")
      .select("id, total_debt, stage, debtors(name)")
      .eq("tenant_id", tenantId)
      .is("deleted_at", null)
      .not("stage", "in", "(encerrado,encerrado_sem_recuperacao,encerrado_com_recuperacao)")
      .order("created_at", { ascending: false })
      .limit(50);

    setCases(
      (data || []).map((c: any) => ({
        id: c.id,
        debtor_name: c.debtors?.name || "N/A",
        total_debt: c.total_debt || 0,
        stage: c.stage,
      }))
    );
    setLoadingCases(false);
  };

  const startSession = () => {
    if (!selectedCaseId) {
      toast.error("Selecione um caso primeiro");
      return;
    }
    setMessages([
      {
        role: "system",
        content: `Sessão de teste iniciada para o caso selecionado. Envie mensagens como se fosse o devedor.`,
        timestamp: new Date(),
      },
    ]);
    setSessionActive(true);
    setSessionEnded(false);
    setSummary(null);
    toast.success("Sessão de negociação iniciada");
  };

  const sendMessage = async () => {
    if (!input.trim() || !selectedCaseId || sending) return;
    const text = input.trim();
    setInput("");

    const userMsg: ChatMessage = { role: "user", content: text, timestamp: new Date() };
    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-agent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({
          case_id: selectedCaseId,
          message: text,
          channel: "test",
          tenant_id: tenantId,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: "system",
            content: `Erro: ${data.message || data.error || res.statusText}`,
            timestamp: new Date(),
          },
        ]);
        return;
      }

      if (data.ok === false) {
        setMessages((prev) => [
          ...prev,
          {
            role: "system",
            content: `Erro: ${data.message || data.error || "Falha"}`,
            timestamp: new Date(),
          },
        ]);
        return;
      }

      if (data.handoff) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.message || "Caso escalado para operador humano.",
            handoff: true,
            trigger: data.trigger,
            timestamp: new Date(),
          },
        ]);
        setSessionActive(false);
        setSessionEnded(true);
        toast.warning(`Handoff disparado: ${data.trigger}`);

        // If we have a summary_id, fetch the summary
        if (data.summary_id) {
          const { data: summaryData } = await supabase
            .from("ai_handoff_summaries")
            .select("conversation_summary, detected_objections, perceived_tone, best_next_action, risk_alerts")
            .eq("id", data.summary_id)
            .single();
          if (summaryData) setSummary(summaryData as SessionSummary);
        }
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.response,
            classification: data.classification,
            turn: data.turn,
            timestamp: new Date(),
          },
        ]);
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { role: "system", content: `Erro de rede: ${err.message}`, timestamp: new Date() },
      ]);
    } finally {
      setSending(false);
    }
  };

  const endSession = async () => {
    // Close any active session for this case
    if (selectedCaseId && tenantId) {
      const { data: activeSession } = await supabase
        .from("ai_sessions")
        .select("id")
        .eq("case_id", selectedCaseId)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (activeSession) {
        await supabase
          .from("ai_sessions")
          .update({ status: "completed", ended_at: new Date().toISOString() })
          .eq("id", activeSession.id);
      }
    }

    setSessionActive(false);
    setSessionEnded(true);
    setMessages((prev) => [
      ...prev,
      { role: "system", content: "Sessão encerrada pelo testador.", timestamp: new Date() },
    ]);
    toast.info("Sessão encerrada");
  };

  const resetAll = () => {
    setMessages([]);
    setSessionActive(false);
    setSessionEnded(false);
    setSummary(null);
    setSelectedCaseId("");
  };

  const selectedCase = cases.find((c) => c.id === selectedCaseId);

  return (
    <AppLayout>
      <div className="p-4 space-y-4 h-[calc(100vh-4rem)]">
        <div className="flex items-center gap-3">
          <Bot className="h-6 w-6 text-primary" />
          <h1 className="text-xl font-bold text-foreground">Teste do Agente IA Negociador</h1>
          <Badge variant="outline" className="text-xs">Uso interno</Badge>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 h-[calc(100%-3rem)]">
          {/* Left: Config + Info */}
          <div className="space-y-4">
            {/* Case selection */}
            <Card>
              <CardHeader className="py-3 px-4">
                <CardTitle className="text-sm">Selecionar Caso</CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4 space-y-3">
                {loadingCases ? (
                  <div className="text-sm text-muted-foreground">Carregando casos...</div>
                ) : cases.length === 0 ? (
                  <div className="text-sm text-muted-foreground">Nenhum caso ativo encontrado.</div>
                ) : (
                  <Select value={selectedCaseId} onValueChange={setSelectedCaseId} disabled={sessionActive}>
                    <SelectTrigger>
                      <SelectValue placeholder="Escolha um caso..." />
                    </SelectTrigger>
                    <SelectContent>
                      {cases.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.debtor_name} — R$ {c.total_debt.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} ({c.stage})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {selectedCase && (
                  <div className="text-xs space-y-1 bg-muted/50 rounded p-2">
                    <div><strong>Devedor:</strong> {selectedCase.debtor_name}</div>
                    <div><strong>Dívida:</strong> R$ {selectedCase.total_debt.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div>
                    <div><strong>Estágio:</strong> {selectedCase.stage}</div>
                    <div className="text-muted-foreground break-all"><strong>ID:</strong> {selectedCase.id}</div>
                  </div>
                )}

                <div className="flex gap-2">
                  {!sessionActive && !sessionEnded && (
                    <Button onClick={startSession} disabled={!selectedCaseId} size="sm" className="flex-1">
                      Iniciar Sessão
                    </Button>
                  )}
                  {sessionActive && (
                    <Button onClick={endSession} variant="destructive" size="sm" className="flex-1">
                      <StopCircle className="h-4 w-4 mr-1" /> Encerrar
                    </Button>
                  )}
                  {sessionEnded && (
                    <Button onClick={resetAll} variant="outline" size="sm" className="flex-1">
                      Nova Sessão
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Classification panel */}
            <Card>
              <CardHeader className="py-3 px-4">
                <CardTitle className="text-sm">Última Classificação</CardTitle>
              </CardHeader>
              <CardContent className="px-4 pb-4">
                {(() => {
                  const lastClassified = [...messages].reverse().find((m) => m.classification);
                  if (!lastClassified?.classification) {
                    return <div className="text-xs text-muted-foreground">Nenhuma classificação ainda.</div>;
                  }
                  const c = lastClassified.classification;
                  return (
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">Intenção</span>
                        <Badge variant="outline" className="text-xs">{INTENT_LABELS[c.intent] || c.intent}</Badge>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">Sentimento</span>
                        <Badge className={`text-xs border ${SENTIMENT_COLORS[c.sentiment] || SENTIMENT_COLORS.neutral}`}>
                          {c.sentiment}
                        </Badge>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-muted-foreground">Confiança</span>
                        <div className="flex items-center gap-1">
                          <div className="w-16 h-2 bg-muted rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${c.confidence >= 70 ? "bg-emerald-500" : c.confidence >= 50 ? "bg-yellow-500" : "bg-destructive"}`}
                              style={{ width: `${c.confidence}%` }}
                            />
                          </div>
                          <span className="font-mono">{c.confidence}%</span>
                        </div>
                      </div>
                      {lastClassified.turn && (
                        <div className="flex justify-between items-center">
                          <span className="text-muted-foreground">Turno</span>
                          <span className="font-mono">{lastClassified.turn}</span>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </CardContent>
            </Card>

            {/* Handoff summary */}
            {summary && (
              <Card className="border-orange-500/30">
                <CardHeader className="py-3 px-4">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-orange-500" /> Resumo do Handoff
                  </CardTitle>
                </CardHeader>
                <CardContent className="px-4 pb-4 space-y-2 text-xs">
                  <div>
                    <span className="font-medium text-muted-foreground">Resumo:</span>
                    <p className="mt-1">{summary.conversation_summary}</p>
                  </div>
                  <Separator />
                  <div>
                    <span className="font-medium text-muted-foreground">Próxima ação:</span>
                    <p className="mt-1">{summary.best_next_action}</p>
                  </div>
                  {summary.detected_objections?.length > 0 && (
                    <>
                      <Separator />
                      <div>
                        <span className="font-medium text-muted-foreground">Objeções detectadas:</span>
                        <ul className="mt-1 space-y-1">
                          {summary.detected_objections.map((o: any, i: number) => (
                            <li key={i} className="bg-muted/50 rounded p-1.5">
                              <div className="font-medium">{o.objection}</div>
                              <div className="text-muted-foreground">→ {o.ai_response}</div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}
                  {summary.risk_alerts?.length > 0 && (
                    <>
                      <Separator />
                      <div>
                        <span className="font-medium text-muted-foreground">Alertas de risco:</span>
                        <ul className="mt-1 space-y-1">
                          {summary.risk_alerts.map((r: any, i: number) => (
                            <li key={i} className="flex items-center gap-1.5">
                              <Badge variant={r.level === "high" || r.level === "critical" ? "destructive" : "outline"} className="text-[10px]">
                                {r.level}
                              </Badge>
                              <span>{r.description}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Center + Right: Chat */}
          <div className="lg:col-span-2 flex flex-col">
            <Card className="flex-1 flex flex-col min-h-0">
              <CardHeader className="py-3 px-4 flex-shrink-0">
                <CardTitle className="text-sm flex items-center gap-2">
                  Chat de Negociação
                  {sessionActive && <Badge className="bg-emerald-500/20 text-emerald-400 text-[10px] border-emerald-500/30">Ativa</Badge>}
                  {sessionEnded && <Badge variant="outline" className="text-[10px]">Encerrada</Badge>}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex-1 flex flex-col min-h-0 px-4 pb-4">
                <ScrollArea className="flex-1 pr-3" ref={scrollRef}>
                  <div className="space-y-3">
                    {messages.length === 0 && (
                      <div className="text-center text-muted-foreground text-sm py-12">
                        Selecione um caso e inicie a sessão para começar o teste.
                      </div>
                    )}
                    {messages.map((msg, i) => (
                      <div key={i}>
                        {msg.role === "system" ? (
                          <div className="text-center text-xs text-muted-foreground py-1 italic">
                            {msg.content}
                          </div>
                        ) : (
                          <div className={`flex gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
                            {msg.role === "assistant" && (
                              <div className="w-7 h-7 rounded-full bg-primary/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                                <Bot className="h-4 w-4 text-primary" />
                              </div>
                            )}
                            <div className={`max-w-[75%] space-y-1`}>
                              <div
                                className={`rounded-lg px-3 py-2 text-sm ${
                                  msg.role === "user"
                                    ? "bg-primary text-primary-foreground"
                                    : msg.handoff
                                    ? "bg-orange-500/10 border border-orange-500/30 text-foreground"
                                    : "bg-muted text-foreground"
                                }`}
                              >
                                {msg.handoff && (
                                  <div className="flex items-center gap-1 text-orange-400 text-xs font-medium mb-1">
                                    <AlertTriangle className="h-3 w-3" />
                                    HANDOFF: {msg.trigger}
                                  </div>
                                )}
                                {msg.content}
                              </div>
                              {msg.classification && (
                                <div className="flex flex-wrap gap-1 px-1">
                                  <Badge variant="outline" className="text-[10px] h-4">
                                    {INTENT_LABELS[msg.classification.intent] || msg.classification.intent}
                                  </Badge>
                                  <Badge className={`text-[10px] h-4 border ${SENTIMENT_COLORS[msg.classification.sentiment] || SENTIMENT_COLORS.neutral}`}>
                                    {msg.classification.sentiment}
                                  </Badge>
                                  <Badge variant="outline" className="text-[10px] h-4 font-mono">
                                    {msg.classification.confidence}%
                                  </Badge>
                                  {msg.turn && (
                                    <Badge variant="outline" className="text-[10px] h-4">
                                      T{msg.turn}
                                    </Badge>
                                  )}
                                </div>
                              )}
                              <div className="text-[10px] text-muted-foreground px-1">
                                {msg.timestamp.toLocaleTimeString("pt-BR")}
                              </div>
                            </div>
                            {msg.role === "user" && (
                              <div className="w-7 h-7 rounded-full bg-muted flex items-center justify-center flex-shrink-0 mt-0.5">
                                <User className="h-4 w-4 text-muted-foreground" />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                    {sending && (
                      <div className="flex gap-2 items-center text-muted-foreground text-sm">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        IA processando...
                      </div>
                    )}
                  </div>
                </ScrollArea>

                {/* Input */}
                <div className="flex gap-2 pt-3 mt-auto flex-shrink-0">
                  <Input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage()}
                    placeholder={sessionActive ? "Digite como se fosse o devedor..." : "Inicie uma sessão primeiro"}
                    disabled={!sessionActive || sending}
                    className="flex-1"
                  />
                  <Button onClick={sendMessage} disabled={!sessionActive || sending || !input.trim()} size="icon">
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}
