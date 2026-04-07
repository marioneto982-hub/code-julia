import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Bot, Clock, MessageSquare, ArrowRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";

const PHASE_LABELS: Record<number, string> = {
  1: "Abordagem",
  2: "Confirmação",
  3: "Apresentação",
  4: "Negociação",
  5: "Fechamento",
};

const PHASE_COLORS: Record<number, string> = {
  1: "bg-[hsl(var(--color-info-500))]",
  2: "bg-[hsl(var(--color-accent-500))]",
  3: "bg-[hsl(var(--color-warning-500))]",
  4: "bg-[hsl(var(--color-success-500))]",
  5: "bg-[hsl(var(--color-success-700))]",
};

interface ActiveConversation {
  id: string;
  case_id: string;
  started_at: string;
  updated_at: string | null;
  total_turns: number | null;
  negotiation_phase: number | null;
  debtor_name: string;
  total_debt: number;
  status: string;
}

function PhaseProgress({ phase }: { phase: number }) {
  return (
    <div className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((p) => (
        <div
          key={p}
          className={`h-1.5 flex-1 rounded-full transition-all ${
            p <= phase ? PHASE_COLORS[p] : "bg-secondary"
          }`}
          title={PHASE_LABELS[p]}
        />
      ))}
    </div>
  );
}

function formatElapsed(dateStr: string): string {
  const ms = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "agora";
  if (mins < 60) return `${mins}min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}min`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

export function ActiveAIConversations() {
  const { tenantId } = useAuth();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<ActiveConversation[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchConversations = async () => {
    if (!tenantId) return;
    try {
      const { data, error } = await supabase
        .from("ai_sessions")
        .select("id, case_id, started_at, created_at, total_turns, negotiation_phase, status, collection_cases(id, total_debt, debtors(name))")
        .eq("tenant_id", tenantId)
        .eq("status", "active")
        .order("started_at", { ascending: false })
        .limit(10) as any;

      if (error) throw error;

      const mapped: ActiveConversation[] = (data || []).map((s: any) => ({
        id: s.id,
        case_id: s.case_id,
        started_at: s.started_at,
        updated_at: s.created_at,
        total_turns: s.total_turns,
        negotiation_phase: s.negotiation_phase || 1,
        debtor_name: s.collection_cases?.debtors?.name || "Desconhecido",
        total_debt: s.collection_cases?.total_debt || 0,
        status: s.status,
      }));

      setConversations(mapped);
    } catch (e) {
      console.error("Error fetching conversations:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConversations();
    // Auto-refresh every 30 seconds
    const interval = setInterval(fetchConversations, 30000);
    return () => clearInterval(interval);
  }, [tenantId]);

  // Realtime subscription
  useEffect(() => {
    if (!tenantId) return;
    const channel = supabase
      .channel("ai-sessions-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "ai_sessions" }, () => {
        fetchConversations();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [tenantId]);

  if (loading) {
    return (
      <Card>
        <CardHeader className="pb-2 px-5 pt-5">
          <CardTitle className="text-md font-medium flex items-center gap-2">
            <Bot className="h-4 w-4 text-[hsl(var(--color-accent-500))]" />
            Conversas IA em Andamento
          </CardTitle>
        </CardHeader>
        <CardContent className="px-5 pb-5">
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-2 px-5 pt-5">
        <div className="flex items-center justify-between">
          <CardTitle className="text-md font-medium flex items-center gap-2">
            <Bot className="h-4 w-4 text-[hsl(var(--color-accent-500))]" />
            Conversas IA em Andamento
          </CardTitle>
          <div className="flex items-center gap-2">
            <span className="text-2xs text-muted-foreground">Atualiza a cada 30s</span>
            <Badge variant="secondary" className="tabular-nums">
              {conversations.length} ativa{conversations.length !== 1 ? "s" : ""}
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-5 pb-5">
        {conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <MessageSquare className="h-6 w-6 mb-2 opacity-30" />
            <p className="text-sm">Nenhuma conversa ativa no momento</p>
          </div>
        ) : (
          <div className="space-y-3">
            {conversations.map((conv) => {
              const lastActivity = conv.updated_at || conv.started_at;
              return (
                <div
                  key={conv.id}
                  className="flex items-center gap-3 p-3 rounded-lg border border-border/50 hover:bg-secondary/50 cursor-pointer transition-colors"
                  onClick={() => navigate(`/cases/${conv.case_id}`)}
                >
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium truncate">{conv.debtor_name}</p>
                      <span className="text-xs font-mono tabular-nums text-muted-foreground">
                        {formatCurrency(conv.total_debt)}
                      </span>
                    </div>

                    <PhaseProgress phase={conv.negotiation_phase || 1} />

                    <div className="flex items-center justify-between text-2xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatElapsed(lastActivity)}
                      </span>
                      <span>
                        Fase {conv.negotiation_phase || 1}: {PHASE_LABELS[conv.negotiation_phase || 1]}
                      </span>
                      <span className="flex items-center gap-0.5">
                        {conv.total_turns || 0} turnos
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
