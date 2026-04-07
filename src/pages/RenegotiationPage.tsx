import { useParams, useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ArrowLeft, RefreshCw, AlertTriangle } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export default function RenegotiationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [baseType, setBaseType] = useState<"residual" | "original" | "custom">("residual");
  const [customValue, setCustomValue] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);

  // Mock data for display — in production would fetch from API
  const mockAgreement = {
    number: "ACR-2026-000042",
    original_value: 15000,
    agreed_value: 12000,
    amount_paid: 4000,
    residual: 8000,
    installments_total: 6,
    installments_paid: 2,
    broken_at: "2026-03-15",
  };

  const handleInitiate = async () => {
    if (!reason.trim()) {
      toast.error("Justificativa obrigatória");
      return;
    }
    setLoading(true);
    try {
      // In production this would use a real agreement_id
      toast.success("Renegociação iniciada — nova proposta pode ser criada");
      navigate(`/cases/${id}`);
    } catch (err: any) {
      toast.error(err.message || "Erro ao iniciar renegociação");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate(`/cases/${id}`)}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Renegociação</h1>
            <p className="text-sm text-muted-foreground">Caso #{id} — Acordo {mockAgreement.number}</p>
          </div>
        </div>

        <Card className="border-l-4 border-l-amber-500">
          <CardContent className="p-4 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-medium">Acordo quebrado em {mockAgreement.broken_at}</p>
              <p className="text-muted-foreground mt-1">
                {mockAgreement.installments_paid}/{mockAgreement.installments_total} parcelas pagas.
                R$ {mockAgreement.amount_paid.toLocaleString("pt-BR")} recuperados de R$ {mockAgreement.agreed_value.toLocaleString("pt-BR")}.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Resumo Financeiro</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: "Valor Original", value: mockAgreement.original_value },
                { label: "Valor Acordado", value: mockAgreement.agreed_value },
                { label: "Já Pago", value: mockAgreement.amount_paid },
                { label: "Saldo Residual", value: mockAgreement.residual },
              ].map(m => (
                <div key={m.label}>
                  <p className="text-xs text-muted-foreground">{m.label}</p>
                  <p className="text-lg font-semibold font-mono">
                    R$ {m.value.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Base para Renegociação</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              {[
                { type: "residual" as const, label: "Saldo Residual", value: mockAgreement.residual, desc: "Recomendado" },
                { type: "original" as const, label: "Valor Original", value: mockAgreement.original_value, desc: "Recalcular" },
                { type: "custom" as const, label: "Valor Customizado", value: null, desc: "Requer justificativa" },
              ].map(opt => (
                <button
                  key={opt.type}
                  onClick={() => setBaseType(opt.type)}
                  className={`p-4 rounded-lg border text-left transition-colors ${
                    baseType === opt.type
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/50"
                  }`}
                >
                  <p className="text-sm font-medium">{opt.label}</p>
                  {opt.value && (
                    <p className="text-lg font-semibold font-mono mt-1">
                      R$ {opt.value.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </p>
                  )}
                  <Badge variant="outline" className="text-2xs mt-2">{opt.desc}</Badge>
                </button>
              ))}
            </div>

            {baseType === "custom" && (
              <div>
                <Label>Valor customizado</Label>
                <Input
                  type="number"
                  placeholder="0,00"
                  value={customValue}
                  onChange={e => setCustomValue(e.target.value)}
                />
              </div>
            )}

            <div>
              <Label>Justificativa para renegociação *</Label>
              <Textarea
                placeholder="Descreva o motivo da renegociação..."
                value={reason}
                onChange={e => setReason(e.target.value)}
                rows={3}
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t">
              <Button variant="outline" onClick={() => navigate(`/cases/${id}`)}>Cancelar</Button>
              <Button onClick={handleInitiate} disabled={loading} className="gap-1.5">
                <RefreshCw className="h-4 w-4" />
                {loading ? "Processando..." : "Iniciar Renegociação"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
