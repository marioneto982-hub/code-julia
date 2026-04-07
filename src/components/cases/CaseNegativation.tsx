import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Ban, Shield, FileDown, AlertTriangle } from "lucide-react";
import { useNegativationRecords, useProtestRecords } from "@/hooks/useNegativation";
import { LoadingState } from "@/components/ui/loading-state";
import { EmptyState } from "@/components/ui/empty-state";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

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
  cancelled: "Cancelada",
  failed: "Falhou",
  intimation_sent: "Intimação Enviada",
  payment_window_open: "Prazo de Pagamento",
};

const statusVariant = (s: string): "default" | "secondary" | "destructive" | "outline" => {
  if (["active", "payment_received"].includes(s)) return "destructive";
  if (["removed", "cancelled"].includes(s)) return "secondary";
  return "outline";
};

function fmt(d: string | null) {
  if (!d) return "—";
  try { return format(new Date(d), "dd/MM/yyyy", { locale: ptBR }); } catch { return d; }
}

function cur(v: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
}

interface Props {
  caseId: string;
}

export function CaseNegativation({ caseId }: Props) {
  const { data: negs, isLoading: negLoading } = useNegativationRecords({ case_id: caseId });
  const { data: pros, isLoading: proLoading } = useProtestRecords({ case_id: caseId });

  if (negLoading || proLoading) return <LoadingState rows={3} />;

  const hasData = (negs && negs.length > 0) || (pros && pros.length > 0);

  if (!hasData) {
    return (
      <EmptyState
        icon={Ban}
        title="Nenhuma negativação ou protesto"
        description="Este caso não possui registros de negativação ou protesto."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Negativations */}
      {negs && negs.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground flex items-center gap-1.5">
            <Ban className="h-4 w-4" /> Negativações
          </h3>
          {negs.map((n) => (
            <Card key={n.id} className={n.status === "payment_received" ? "border-destructive" : ""}>
              <CardContent className="py-3 px-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-mono text-sm font-medium text-foreground">{n.negativation_number}</span>
                    <span className="mx-2 text-muted-foreground">·</span>
                    <span className="text-sm text-foreground">{cur(n.debt_value)}</span>
                  </div>
                  <Badge variant={statusVariant(n.status)}>
                    {statusLabels[n.status] || n.status}
                  </Badge>
                </div>
                <div className="flex gap-4 text-xs text-muted-foreground mt-1">
                  <span>Provedor: {n.provider}</span>
                  <span>Vencimento: {fmt(n.debt_due_date)}</span>
                  {n.activated_at && <span>Ativada: {fmt(n.activated_at)}</span>}
                  {n.expiration_date && <span>Expira: {fmt(n.expiration_date)}</span>}
                  {n.removed_at && <span>Removida: {fmt(n.removed_at)}</span>}
                </div>
                {n.status === "payment_received" && (
                  <div className="flex items-center gap-2 mt-2 text-xs text-destructive">
                    <AlertTriangle className="h-3 w-3" />
                    Remoção obrigatória até {fmt(n.removal_deadline)}
                  </div>
                )}
                {n.anuencia_letter_path && (
                  <Button size="sm" variant="ghost" className="mt-1 gap-1 text-xs h-7">
                    <FileDown className="h-3 w-3" /> Carta de Anuência
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Protests */}
      {pros && pros.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-muted-foreground flex items-center gap-1.5">
            <Shield className="h-4 w-4" /> Protestos
          </h3>
          {pros.map((p) => (
            <Card key={p.id}>
              <CardContent className="py-3 px-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-mono text-sm font-medium text-foreground">{p.protest_number}</span>
                    <span className="mx-2 text-muted-foreground">·</span>
                    <span className="text-sm text-foreground">{cur(p.debt_value)}</span>
                  </div>
                  <Badge variant={statusVariant(p.status)}>
                    {statusLabels[p.status] || p.status}
                  </Badge>
                </div>
                <div className="flex gap-4 text-xs text-muted-foreground mt-1">
                  <span>Cartório: {p.cartorio_name || "—"}</span>
                  {p.cartorio_protocol && <span>Protocolo: {p.cartorio_protocol}</span>}
                  {p.intimation_date && <span>Intimação: {fmt(p.intimation_date)}</span>}
                  {p.payment_window_deadline && <span>Prazo pgto: {fmt(p.payment_window_deadline)}</span>}
                  {p.cancellation_costs && <span>Custas: {cur(p.cancellation_costs)}</span>}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
