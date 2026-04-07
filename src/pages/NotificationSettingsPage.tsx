import { useState, useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Settings, Bell, Volume2, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

const NOTIFICATION_TYPES = [
  { key: "handoff_received", label: "Handoff da IA recebido" },
  { key: "approval_expiring", label: "Aprovação expirando" },
  { key: "approval_decided", label: "Aprovação decidida" },
  { key: "promise_due_today", label: "Promessa vence hoje" },
  { key: "promise_broken", label: "Promessa quebrada" },
  { key: "boleto_overdue", label: "Boleto vencido" },
  { key: "case_assigned", label: "Caso atribuído" },
  { key: "case_escalated", label: "Caso escalado" },
  { key: "task_overdue", label: "Tarefa atrasada" },
  { key: "agreement_broken", label: "Acordo quebrado" },
  { key: "sla_violation", label: "Violação de SLA" },
  { key: "goal_achieved", label: "Meta atingida" },
  { key: "import_completed", label: "Importação concluída" },
  { key: "report_ready", label: "Relatório pronto" },
  { key: "system_alert", label: "Alerta do sistema" },
];

export default function NotificationSettingsPage() {
  const { user } = useAuth();
  const [prefs, setPrefs] = useState<Record<string, { in_app: boolean; email_digest: boolean }>>({});
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [browserEnabled, setBrowserEnabled] = useState(false);
  const [emailDigestEnabled, setEmailDigestEnabled] = useState(false);
  const [emailDigestTime, setEmailDigestTime] = useState("08:00");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    loadPrefs();
  }, [user?.id]);

  const loadPrefs = async () => {
    setError(null);
    try {
      const { data, error } = await supabase.from("notification_preferences").select("*").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      if (data) {
        setPrefs((data.preferences as Record<string, { in_app: boolean; email_digest: boolean }>) || {});
        setSoundEnabled(data.sound_enabled ?? true);
        setBrowserEnabled(data.browser_notifications_enabled ?? false);
        setEmailDigestEnabled(data.email_digest_enabled ?? false);
        setEmailDigestTime(data.email_digest_time || "08:00");
      } else {
        const defaultPrefs: Record<string, { in_app: boolean; email_digest: boolean }> = {};
        NOTIFICATION_TYPES.forEach((t) => { defaultPrefs[t.key] = { in_app: true, email_digest: false }; });
        setPrefs(defaultPrefs);
      }
    } catch (err: any) {
      setError(err?.message || "Erro ao carregar preferências de notificação.");
    } finally {
      setLoading(false);
    }
  };

  const togglePref = (key: string, field: "in_app" | "email_digest") => {
    setPrefs((prev) => ({
      ...prev,
      [key]: { ...prev[key], [field]: !(prev[key]?.[field] ?? (field === "in_app")) },
    }));
  };

  const save = async () => {
    const payload = {
      user_id: user!.id,
      preferences: prefs,
      sound_enabled: soundEnabled,
      browser_notifications_enabled: browserEnabled,
      email_digest_enabled: emailDigestEnabled,
      email_digest_time: emailDigestTime,
    };
    const { error } = await supabase.from("notification_preferences").upsert(payload, { onConflict: "user_id" });
    if (error) toast.error("Erro ao salvar preferências");
    else toast.success("Preferências salvas com sucesso");
  };

  const requestBrowserPermission = async () => {
    if ("Notification" in window) {
      const permission = await Notification.requestPermission();
      setBrowserEnabled(permission === "granted");
    }
  };

  if (loading) return <AppLayout><div className="p-6 text-center text-muted-foreground">Carregando...</div></AppLayout>;
  if (error) {
    return (
      <AppLayout>
        <div className="p-6 max-w-3xl mx-auto">
          <Card>
            <CardContent className="py-10 text-center text-destructive flex flex-col items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              <span>{error}</span>
            </CardContent>
          </Card>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="p-6 max-w-3xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Settings className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">Preferências de Notificação</h1>
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Bell className="h-4 w-4" /> Configurações Gerais</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-2"><Volume2 className="h-4 w-4" /> Som para notificações urgentes</Label>
              <Switch checked={soundEnabled} onCheckedChange={setSoundEnabled} />
            </div>
            <div className="flex items-center justify-between">
              <Label>Notificações do browser</Label>
              <div className="flex items-center gap-2">
                <Switch checked={browserEnabled} onCheckedChange={setBrowserEnabled} />
                {!browserEnabled && <Button variant="outline" size="sm" onClick={requestBrowserPermission}>Solicitar permissão</Button>}
              </div>
            </div>
            <div className="flex items-center justify-between">
              <Label>Digest por e-mail</Label>
              <Switch checked={emailDigestEnabled} onCheckedChange={setEmailDigestEnabled} />
            </div>
            {emailDigestEnabled && (
              <div className="flex items-center justify-between">
                <Label>Horário do digest</Label>
                <Input type="time" value={emailDigestTime} onChange={(e) => setEmailDigestTime(e.target.value)} className="w-32" />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Por tipo de notificação</CardTitle></CardHeader>
          <CardContent>
            <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-3 items-center">
              <span className="text-sm font-medium text-muted-foreground">Tipo</span>
              <span className="text-sm font-medium text-muted-foreground text-center">In-app</span>
              <span className="text-sm font-medium text-muted-foreground text-center">E-mail</span>
              {NOTIFICATION_TYPES.map((t) => (
                <>
                  <span key={`label-${t.key}`} className="text-sm">{t.label}</span>
                  <div key={`app-${t.key}`} className="flex justify-center">
                    <Switch checked={prefs[t.key]?.in_app ?? true} onCheckedChange={() => togglePref(t.key, "in_app")} />
                  </div>
                  <div key={`email-${t.key}`} className="flex justify-center">
                    <Switch checked={prefs[t.key]?.email_digest ?? false} onCheckedChange={() => togglePref(t.key, "email_digest")} />
                  </div>
                </>
              ))}
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button onClick={save}>Salvar Preferências</Button>
        </div>
      </div>
    </AppLayout>
  );
}
