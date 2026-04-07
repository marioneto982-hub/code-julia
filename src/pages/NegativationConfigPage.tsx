import { useState, useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertTriangle, Save } from "lucide-react";
import { LoadingState } from "@/components/ui/loading-state";
import { useNegativationConfig, useProtestConfig } from "@/hooks/useNegativation";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export default function NegativationConfigPage() {
  const { data: negConfig, isLoading: negLoading } = useNegativationConfig();
  const { data: proConfig, isLoading: proLoading } = useProtestConfig();

  const [negForm, setNegForm] = useState({
    provider: "mock",
    auto_negativate_after_days: 60,
    prior_notification_days: 10,
    requires_approval: true,
    auto_remove_after_payment: true,
    removal_deadline_business_days: 5,
    min_debt_value_for_negativation: 100,
    notification_channel: "email",
    active: true,
  });

  const [proForm, setProForm] = useState({
    provider: "mock",
    auto_protest_after_days: 90,
    requires_approval: true,
    auto_cancel_after_payment: true,
    min_debt_value_for_protest: 500,
    active: true,
  });

  useEffect(() => {
    if (negConfig) {
      setNegForm({
        provider: negConfig.provider || "mock",
        auto_negativate_after_days: negConfig.auto_negativate_after_days ?? 60,
        prior_notification_days: negConfig.prior_notification_days ?? 10,
        requires_approval: negConfig.requires_approval ?? true,
        auto_remove_after_payment: negConfig.auto_remove_after_payment ?? true,
        removal_deadline_business_days: negConfig.removal_deadline_business_days ?? 5,
        min_debt_value_for_negativation: negConfig.min_debt_value_for_negativation ?? 100,
        notification_channel: negConfig.notification_channel || "email",
        active: negConfig.active ?? true,
      });
    }
  }, [negConfig]);

  useEffect(() => {
    if (proConfig) {
      setProForm({
        provider: proConfig.provider || "mock",
        auto_protest_after_days: proConfig.auto_protest_after_days ?? 90,
        requires_approval: true,
        auto_cancel_after_payment: proConfig.auto_cancel_after_payment ?? true,
        min_debt_value_for_protest: proConfig.min_debt_value_for_protest ?? 500,
        active: proConfig.active ?? true,
      });
    }
  }, [proConfig]);

  const saveNegConfig = async () => {
    try {
      if (negConfig?.id) {
        await supabase.from("negativation_configs").update(negForm as any).eq("id", negConfig.id);
      } else {
        await supabase.from("negativation_configs").insert(negForm as any);
      }
      toast.success("Configuração de negativação salva");
    } catch {
      toast.error("Erro ao salvar configuração");
    }
  };

  const saveProConfig = async () => {
    try {
      if (proConfig?.id) {
        await supabase.from("protest_configs").update(proForm as any).eq("id", proConfig.id);
      } else {
        await supabase.from("protest_configs").insert(proForm as any);
      }
      toast.success("Configuração de protesto salva");
    } catch {
      toast.error("Erro ao salvar configuração");
    }
  };

  if (negLoading || proLoading) return <AppLayout><LoadingState rows={8} /></AppLayout>;

  return (
    <AppLayout>
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Configuração de Negativação e Protesto</h1>
          <p className="text-muted-foreground">Configure provedores, regras de automação e limites legais</p>
        </div>

        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Aviso Legal Importante</AlertTitle>
          <AlertDescription>
            A negativação indevida pode gerar indenização por dano moral (CDC Art. 42 e 43).
            Certifique-se de que o processo segue todos os requisitos legais antes de ativar a automação.
          </AlertDescription>
        </Alert>

        {/* Negativation Config */}
        <Card>
          <CardHeader>
            <CardTitle>Negativação</CardTitle>
            <CardDescription>Configuração de negativação em birôs de crédito</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Provedor</Label>
                <Select value={negForm.provider} onValueChange={(v) => setNegForm({ ...negForm, provider: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mock">Mock (Desenvolvimento)</SelectItem>
                    <SelectItem value="serasa_experian">Serasa Experian</SelectItem>
                    <SelectItem value="spc_boa_vista">SPC / Boa Vista</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Canal de notificação prévia</Label>
                <Select value={negForm.notification_channel} onValueChange={(v) => setNegForm({ ...negForm, notification_channel: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="email">E-mail</SelectItem>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="sms">SMS</SelectItem>
                    <SelectItem value="all">Todos</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Negativar automaticamente após (dias de atraso)</Label>
                <Input type="number" value={negForm.auto_negativate_after_days} onChange={(e) => setNegForm({ ...negForm, auto_negativate_after_days: +e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Notificação prévia (dias antes — mín. legal: 10)</Label>
                <Input type="number" min={10} value={negForm.prior_notification_days} onChange={(e) => setNegForm({ ...negForm, prior_notification_days: Math.max(10, +e.target.value) })} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Valor mínimo de dívida para negativar (R$)</Label>
                <Input type="number" step="0.01" value={negForm.min_debt_value_for_negativation} onChange={(e) => setNegForm({ ...negForm, min_debt_value_for_negativation: +e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Prazo de remoção após pagamento (dias úteis)</Label>
                <Input type="number" value={negForm.removal_deadline_business_days} onChange={(e) => setNegForm({ ...negForm, removal_deadline_business_days: +e.target.value })} />
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <Label>Requer aprovação antes de negativar</Label>
                <Switch checked={negForm.requires_approval} onCheckedChange={(v) => setNegForm({ ...negForm, requires_approval: v })} />
              </div>
              <div className="flex items-center justify-between">
                <Label>Remover automaticamente após pagamento</Label>
                <Switch checked={negForm.auto_remove_after_payment} onCheckedChange={(v) => setNegForm({ ...negForm, auto_remove_after_payment: v })} />
              </div>
              <div className="flex items-center justify-between">
                <Label>Módulo ativo</Label>
                <Switch checked={negForm.active} onCheckedChange={(v) => setNegForm({ ...negForm, active: v })} />
              </div>
            </div>

            <Button onClick={saveNegConfig} className="gap-2"><Save className="h-4 w-4" /> Salvar Negativação</Button>
          </CardContent>
        </Card>

        <Separator />

        {/* Protest Config */}
        <Card>
          <CardHeader>
            <CardTitle>Protesto</CardTitle>
            <CardDescription>Configuração de protesto em cartório via e-Protesto</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Provedor</Label>
                <Select value={proForm.provider} onValueChange={(v) => setProForm({ ...proForm, provider: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mock">Mock (Desenvolvimento)</SelectItem>
                    <SelectItem value="eprotesto">e-Protesto / IEPTB</SelectItem>
                    <SelectItem value="cartorio_digital">Cartório Digital</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Protestar automaticamente após (dias de atraso)</Label>
                <Input type="number" value={proForm.auto_protest_after_days} onChange={(e) => setProForm({ ...proForm, auto_protest_after_days: +e.target.value })} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Valor mínimo de dívida para protestar (R$)</Label>
              <Input type="number" step="0.01" value={proForm.min_debt_value_for_protest} onChange={(e) => setProForm({ ...proForm, min_debt_value_for_protest: +e.target.value })} />
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <Label>Aprovação obrigatória para protesto</Label>
                <Switch checked disabled />
              </div>
              <div className="flex items-center justify-between">
                <Label>Cancelar automaticamente após pagamento</Label>
                <Switch checked={proForm.auto_cancel_after_payment} onCheckedChange={(v) => setProForm({ ...proForm, auto_cancel_after_payment: v })} />
              </div>
              <div className="flex items-center justify-between">
                <Label>Módulo ativo</Label>
                <Switch checked={proForm.active} onCheckedChange={(v) => setProForm({ ...proForm, active: v })} />
              </div>
            </div>

            <Button onClick={saveProConfig} className="gap-2"><Save className="h-4 w-4" /> Salvar Protesto</Button>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
