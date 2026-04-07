import { useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, Phone, Mic, Brain, Clock, Save } from "lucide-react";
import { useVoIPConfig } from "@/hooks/useVoIP";
import { LoadingState } from "@/components/ui/loading-state";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export default function VoIPConfigPage() {
  const { data: config, isLoading, refetch } = useVoIPConfig();
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    provider: "mock",
    default_from_number: "",
    caller_id_strategy: "fixed",
    call_recording_enabled: true,
    recording_retention_days: 180,
    transcription_enabled: true,
    transcription_provider: "mock",
    auto_sentiment_analysis: true,
    inter_call_pause_seconds: 30,
    max_concurrent_calls_per_operator: 1,
    respect_contact_window: true,
    recording_warning_message: "Esta chamada poderá ser gravada para fins de qualidade.",
    active: true,
  });

  useEffect(() => {
    if (config) {
      setForm({
        provider: config.provider,
        default_from_number: config.default_from_number || "",
        caller_id_strategy: config.caller_id_strategy,
        call_recording_enabled: config.call_recording_enabled,
        recording_retention_days: config.recording_retention_days,
        transcription_enabled: config.transcription_enabled,
        transcription_provider: config.transcription_provider,
        auto_sentiment_analysis: config.auto_sentiment_analysis,
        inter_call_pause_seconds: config.inter_call_pause_seconds,
        max_concurrent_calls_per_operator: config.max_concurrent_calls_per_operator,
        respect_contact_window: config.respect_contact_window,
        recording_warning_message: config.recording_warning_message || "",
        active: config.active,
      });
    }
  }, [config]);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (config?.id) {
        const { error } = await (supabase as any)
          .from("voip_configs")
          .update({ ...form, updated_at: new Date().toISOString() })
          .eq("id", config.id);
        if (error) throw error;
      }
      toast.success("Configurações VoIP salvas com sucesso");
      refetch();
    } catch (err: unknown) {
      toast.error("Erro ao salvar: " + (err instanceof Error ? err.message : "Erro desconhecido"));
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <AppLayout><LoadingState rows={10} /></AppLayout>;

  return (
    <AppLayout>
      <div className="space-y-6 max-w-4xl">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Configuração VoIP</h1>
            <p className="text-muted-foreground">Provedor, gravação, transcrição e discagem</p>
          </div>
          <Button onClick={handleSave} disabled={saving}>
            <Save className="h-4 w-4 mr-2" />
            {saving ? "Salvando..." : "Salvar"}
          </Button>
        </div>

        {/* Provider */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Phone className="h-5 w-5" /> Provedor VoIP
            </CardTitle>
            <CardDescription>Selecione e configure o provedor de telefonia</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Provedor ativo</Label>
                <Select value={form.provider} onValueChange={(v) => setForm({ ...form, provider: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mock">Mock (Desenvolvimento)</SelectItem>
                    <SelectItem value="twilio">Twilio</SelectItem>
                    <SelectItem value="vonage">Vonage</SelectItem>
                    <SelectItem value="totalvoice">TotalVoice</SelectItem>
                    <SelectItem value="zenvia">Zenvia</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Número padrão (bina)</Label>
                <Input
                  value={form.default_from_number}
                  onChange={(e) => setForm({ ...form, default_from_number: e.target.value })}
                  placeholder="+5511999999999"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Estratégia de bina</Label>
                <Select
                  value={form.caller_id_strategy}
                  onValueChange={(v) => setForm({ ...form, caller_id_strategy: v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fixed">Número fixo</SelectItem>
                    <SelectItem value="smart_ddd">Bina inteligente (mesmo DDD)</SelectItem>
                    <SelectItem value="pool_random">Pool aleatório</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Status</Label>
                <div className="flex items-center gap-2 mt-2">
                  <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
                  <span className="text-sm">{form.active ? "Ativo" : "Inativo"}</span>
                </div>
              </div>
            </div>
            {form.provider !== "mock" && (
              <div className="p-3 bg-muted rounded-lg">
                <p className="text-sm text-muted-foreground">
                  Credenciais do provedor devem ser configuradas via backend secrets.
                </p>
                <Badge variant="outline" className="mt-1">
                  {form.provider === "twilio" ? "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN" :
                    form.provider === "vonage" ? "VONAGE_API_KEY, VONAGE_API_SECRET" :
                      "TOTALVOICE_TOKEN"}
                </Badge>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recording */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mic className="h-5 w-5" /> Gravação e Transcrição
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <Label>Gravar chamadas</Label>
                <p className="text-xs text-muted-foreground">Gravação automática de todas as chamadas</p>
              </div>
              <Switch
                checked={form.call_recording_enabled}
                onCheckedChange={(v) => setForm({ ...form, call_recording_enabled: v })}
              />
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label>Transcrever chamadas</Label>
                <p className="text-xs text-muted-foreground">Transcrição automática após encerrar</p>
              </div>
              <Switch
                checked={form.transcription_enabled}
                onCheckedChange={(v) => setForm({ ...form, transcription_enabled: v })}
              />
            </div>
            {form.transcription_enabled && (
              <div>
                <Label>Provedor de transcrição</Label>
                <Select
                  value={form.transcription_provider}
                  onValueChange={(v) => setForm({ ...form, transcription_provider: v })}
                >
                  <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="mock">Mock</SelectItem>
                    <SelectItem value="openai_whisper">OpenAI Whisper</SelectItem>
                    <SelectItem value="google_speech">Google Speech-to-Text</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label>Retenção de gravações (dias)</Label>
              <Input
                type="number"
                className="w-32"
                value={form.recording_retention_days}
                onChange={(e) => setForm({ ...form, recording_retention_days: parseInt(e.target.value) || 180 })}
              />
            </div>
            <Separator />
            <div>
              <Label>Mensagem de aviso de gravação</Label>
              <Input
                value={form.recording_warning_message}
                onChange={(e) => setForm({ ...form, recording_warning_message: e.target.value })}
                placeholder="Esta chamada poderá ser gravada..."
              />
            </div>
          </CardContent>
        </Card>

        {/* AI Analysis */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Brain className="h-5 w-5" /> Análise por IA
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div>
                <Label>Análise de sentimento automática</Label>
                <p className="text-xs text-muted-foreground">IA analisa transcrição após cada chamada</p>
              </div>
              <Switch
                checked={form.auto_sentiment_analysis}
                onCheckedChange={(v) => setForm({ ...form, auto_sentiment_analysis: v })}
              />
            </div>
          </CardContent>
        </Card>

        {/* Dialing */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5" /> Discagem
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Pausa entre chamadas (segundos)</Label>
                <Input
                  type="number"
                  className="w-32"
                  value={form.inter_call_pause_seconds}
                  onChange={(e) => setForm({ ...form, inter_call_pause_seconds: parseInt(e.target.value) || 30 })}
                />
              </div>
              <div>
                <Label>Máx. chamadas simultâneas por operador</Label>
                <Input
                  type="number"
                  className="w-32"
                  value={form.max_concurrent_calls_per_operator}
                  onChange={(e) => setForm({ ...form, max_concurrent_calls_per_operator: parseInt(e.target.value) || 1 })}
                />
              </div>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label>Respeitar janela de horário</Label>
                <p className="text-xs text-muted-foreground">Bloquear chamadas fora de 08:00-20:00</p>
              </div>
              <Switch
                checked={form.respect_contact_window}
                onCheckedChange={(v) => setForm({ ...form, respect_contact_window: v })}
              />
            </div>
          </CardContent>
        </Card>

        {/* Legal warning */}
        <Card className="border-destructive/30 bg-destructive/5">
          <CardContent className="pt-4">
            <div className="flex gap-3">
              <AlertTriangle className="h-5 w-5 text-destructive flex-shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-medium mb-1">Aviso Legal sobre Gravação de Chamadas</p>
                <p className="text-muted-foreground">
                  A gravação de chamadas requer consentimento do interlocutor conforme Marco Civil da Internet
                  e orientação do STJ. Inclua aviso de gravação no início de cada chamada.
                  Chamadas de cobrança não devem ser realizadas fora do horário 08:00-20:00 (CDC Art. 42).
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
