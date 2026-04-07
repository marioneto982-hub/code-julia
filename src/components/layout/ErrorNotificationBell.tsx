import { Bell, AlertTriangle, MessageSquareWarning, ShieldAlert, RotateCcw, FileText, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useUnreadErrors, getErrorLabel, useMarkErrorRead, type ConversationError } from "@/hooks/useConversationErrors";
import { useNavigate } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

const ERROR_ICONS: Record<string, typeof AlertTriangle> = {
  ERRO_DUPLA_PERGUNTA: MessageSquareWarning,
  ERRO_PALAVRA_PROIBIDA: FileText,
  ERRO_ESCALADA_INDEVIDA: ShieldAlert,
  ERRO_REPETICAO_FASE: RotateCcw,
  ERRO_MENSAGEM_LONGA: FileText,
};

const ERROR_COLORS: Record<string, string> = {
  ERRO_ESCALADA_INDEVIDA: "text-destructive",
  ERRO_DUPLA_PERGUNTA: "text-[hsl(var(--color-warning-600))]",
  ERRO_PALAVRA_PROIBIDA: "text-orange-500",
  ERRO_REPETICAO_FASE: "text-muted-foreground",
  ERRO_MENSAGEM_LONGA: "text-muted-foreground",
};

export function ErrorNotificationBell() {
  const { data: errors = [] } = useUnreadErrors();
  const markRead = useMarkErrorRead();
  const navigate = useNavigate();
  const prevCountRef = useRef(0);

  // Toast for new errors
  useEffect(() => {
    if (errors.length > prevCountRef.current && prevCountRef.current > 0) {
      const newest = errors[0];
      if (newest?.requer_humano) {
        toast.warning(
          `⚠ Julia encontrou um problema com ${newest.devedor_nome || "devedor"} — ${getErrorLabel(newest.tipo_erro)}`,
          {
            duration: 8000,
            action: {
              label: "Ver agora",
              onClick: () => {
                markRead.mutate(newest.id);
                navigate(`/inbox?case=${newest.caso_id}`);
              },
            },
          }
        );
      }
    }
    prevCountRef.current = errors.length;
  }, [errors.length]);

  const handleViewConversation = (err: ConversationError) => {
    markRead.mutate(err.id);
    navigate(`/inbox?case=${err.caso_id}`);
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <div className="relative">
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
            <Bell className="h-4 w-4" />
          </Button>
          {errors.length > 0 && (
            <Badge className="absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 text-[10px] bg-destructive text-destructive-foreground border-0 pointer-events-none">
              {errors.length}
            </Badge>
          )}
        </div>
      </PopoverTrigger>
      <PopoverContent className="w-96 p-0" align="end">
        <div className="px-4 py-3 border-b">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-medium">Alertas da Julia</h4>
            <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => navigate("/errors")}>
              Ver todos
            </Button>
          </div>
        </div>
        <div className="max-h-96 overflow-y-auto">
          {errors.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              <CheckCircle2 className="h-6 w-6 mx-auto mb-2 opacity-40" />
              Nenhum alerta pendente
            </div>
          ) : (
            errors.map((err) => {
              const Icon = ERROR_ICONS[err.tipo_erro] || AlertTriangle;
              const color = ERROR_COLORS[err.tipo_erro] || "text-muted-foreground";
              return (
                <div
                  key={err.id}
                  className="px-4 py-3 border-b last:border-0 hover:bg-muted/50 cursor-pointer transition-colors"
                  onClick={() => handleViewConversation(err)}
                >
                  <div className="flex gap-3">
                    <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${color}`} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{err.devedor_nome || "Devedor"}</p>
                      <p className="text-xs text-muted-foreground">
                        {getErrorLabel(err.tipo_erro)} · Fase {err.fase_atual}
                      </p>
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-2xs text-muted-foreground">
                          {formatDistanceToNow(new Date(err.created_at), { addSuffix: true, locale: ptBR })}
                        </span>
                        {err.autocorrigido ? (
                          <span className="text-2xs text-[hsl(var(--color-success-600))] flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" /> Corrigido
                          </span>
                        ) : (
                          <span className="text-2xs text-destructive flex items-center gap-1">
                            <AlertTriangle className="h-3 w-3" /> Requer atenção
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
