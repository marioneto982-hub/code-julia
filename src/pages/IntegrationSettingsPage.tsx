import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import {
  useIntegrationConfigs,
  useIntegrationMutation,
  INTEGRATION_TYPES,
  ADAPTERS,
  STATUS_CONFIG,
  type IntegrationType,
  type IntegrationConfig,
} from "@/hooks/useIntegrations";
import {
  MessageCircle, Mail, Phone, Search, Receipt, PenTool,
  Settings, TestTube, RotateCcw, CheckCircle2, XCircle, AlertTriangle,
} from "lucide-react";
import { GoogleCalendarCard } from "@/components/integrations/GoogleCalendarCard";

const ICONS: Record<string, React.ElementType> = {
  MessageCircle, Mail, Phone, Search, Receipt, PenTool,
};

export default function IntegrationSettingsPage() {
  const { data: configs, isLoading } = useIntegrationConfigs();
  const mutation = useIntegrationMutation();
  const [selectedType, setSelectedType] = useState<IntegrationType | null>(null);
  const [editForm, setEditForm] = useState<Partial<IntegrationConfig>>({});

  const getConfig = (type: IntegrationType): IntegrationConfig | undefined =>
    configs?.find((c) => c.integration_type === type);

  const openConfig = (type: IntegrationType) => {
    const existing = getConfig(type);
    setEditForm({
      integration_type: type,
      active_adapter: existing?.active_adapter || "mock",
      is_mock: existing?.is_mock ?? true,
      max_retries: existing?.max_retries ?? 3,
      timeout_seconds: existing?.timeout_seconds ?? 30,
      circuit_breaker_threshold: existing?.circuit_breaker_threshold ?? 5,
      status: existing?.status || "inactive",
    });
    setSelectedType(type);
  };

  const handleSave = async () => {
    if (!selectedType) return;
    try {
      await mutation.mutateAsync({
        action: "save_config",
        integration_type: selectedType,
        ...editForm,
      });
      toast.success("Configuração salva");
      setSelectedType(null);
    } catch {
      toast.error("Erro ao salvar configuração");
    }
  };

  const handleTest = async (type: IntegrationType) => {
    try {
      await mutation.mutateAsync({ action: "test_connection", integration_type: type });
      toast.success("Teste realizado com sucesso (mock)");
    } catch {
      toast.error("Falha no teste de conexão");
    }
  };

  const handleResetCircuit = async (type: IntegrationType) => {
    try {
      await mutation.mutateAsync({ action: "reset_circuit_breaker", integration_type: type });
      toast.success("Circuit breaker resetado");
    } catch {
      toast.error("Erro ao resetar circuit breaker");
    }
  };

  if (isLoading) {
    return (
      <AppLayout>
        <div className="space-y-6 p-6">
          <Skeleton className="h-8 w-64" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="h-48" />
            ))}
          </div>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6 p-6">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Integrações Externas</h1>
          <p className="text-muted-foreground">
            Configure provedores de mensageria, boletos, enriquecimento e assinatura eletrônica.
          </p>
        </div>

        <div className="mb-2">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-3">OAuth / Calendário</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <GoogleCalendarCard />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {(Object.keys(INTEGRATION_TYPES) as IntegrationType[]).map((type) => {
            const info = INTEGRATION_TYPES[type];
            const config = getConfig(type);
            const IconComp = ICONS[info.icon] || Settings;
            const statusCfg = STATUS_CONFIG[config?.status || "inactive"];

            return (
              <Card key={type} className="relative">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-primary/10">
                        <IconComp className="h-5 w-5 text-primary" />
                      </div>
                      <div>
                        <CardTitle className="text-base">{info.label}</CardTitle>
                        <CardDescription className="text-xs mt-1">{info.description}</CardDescription>
                      </div>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Status</span>
                    <Badge variant="outline" className={statusCfg.color}>{statusCfg.label}</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Provedor</span>
                    <span className="text-sm font-medium">
                      {ADAPTERS[type].find((a) => a.id === (config?.active_adapter || "mock"))?.label || "Mock"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Credenciais</span>
                    {config?.credentials_configured ? (
                      <span className="flex items-center gap-1 text-sm text-green-700">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Configuradas
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-sm text-muted-foreground">
                        <XCircle className="h-3.5 w-3.5" /> Não configuradas
                      </span>
                    )}
                  </div>
                  {config?.last_failure_at && (
                    <div className="flex items-center gap-1 text-xs text-destructive">
                      <AlertTriangle className="h-3 w-3" />
                      Última falha: {new Date(config.last_failure_at).toLocaleString("pt-BR")}
                    </div>
                  )}
                  {config?.status === "circuit_open" && (
                    <Button
                      size="sm"
                      variant="destructive"
                      className="w-full"
                      onClick={() => handleResetCircuit(type)}
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1" /> Resetar Circuit Breaker
                    </Button>
                  )}
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" variant="outline" className="flex-1" onClick={() => handleTest(type)}>
                      <TestTube className="h-3.5 w-3.5 mr-1" /> Testar
                    </Button>
                    <Button size="sm" className="flex-1" onClick={() => openConfig(type)}>
                      <Settings className="h-3.5 w-3.5 mr-1" /> Configurar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Config Dialog */}
        <Dialog open={!!selectedType} onOpenChange={() => setSelectedType(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>
                Configurar {selectedType ? INTEGRATION_TYPES[selectedType].label : ""}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label>Provedor</Label>
                <Select
                  value={editForm.active_adapter || "mock"}
                  onValueChange={(v) => setEditForm({ ...editForm, active_adapter: v, is_mock: v === "mock" })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {selectedType && ADAPTERS[selectedType].map((a) => (
                      <SelectItem key={a.id} value={a.id}>{a.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center justify-between">
                <Label>Usar Mock</Label>
                <Switch
                  checked={editForm.is_mock ?? true}
                  onCheckedChange={(v) => setEditForm({ ...editForm, is_mock: v })}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label className="text-xs">Timeout (s)</Label>
                  <Input
                    type="number"
                    value={editForm.timeout_seconds ?? 30}
                    onChange={(e) => setEditForm({ ...editForm, timeout_seconds: +e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-xs">Max Retries</Label>
                  <Input
                    type="number"
                    value={editForm.max_retries ?? 3}
                    onChange={(e) => setEditForm({ ...editForm, max_retries: +e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-xs">CB Threshold</Label>
                  <Input
                    type="number"
                    value={editForm.circuit_breaker_threshold ?? 5}
                    onChange={(e) => setEditForm({ ...editForm, circuit_breaker_threshold: +e.target.value })}
                  />
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <Button variant="outline" className="flex-1" onClick={() => setSelectedType(null)}>
                  Cancelar
                </Button>
                <Button className="flex-1" onClick={handleSave} disabled={mutation.isPending}>
                  {mutation.isPending ? "Salvando..." : "Salvar Configuração"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppLayout>
  );
}
