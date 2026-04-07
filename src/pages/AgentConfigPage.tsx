import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Bot, Shield, Settings, Zap, AlertTriangle, Save } from "lucide-react";
import { useAIAgentConfig, useSaveAIAgentConfig } from "@/hooks/useAIAgent";
import { useState, useEffect } from "react";
import { PIPELINE_STAGES } from "@/lib/case-pipeline";
import { AutoDispatchSection, type AutoDispatchState } from "@/components/agent-config/AutoDispatchSection";
import { JuliaDispatchSection } from "@/components/agent-config/JuliaDispatchSection";

const DEFAULT_DISPATCH: AutoDispatchState = {
  globalEnabled: true,
  startHour: "08:00",
  endHour: "18:00",
  satStartHour: "08:00",
  satEndHour: "12:00",
  intervalSec: 30,
  triggers: [1, 2, 3, 4, 5, 6].map((id) => ({ id, enabled: true })),
};

export default function AgentConfigPage() {
  const { data: config, isLoading } = useAIAgentConfig();
  const saveConfig = useSaveAIAgentConfig();

  const [form, setForm] = useState({
    agent_name: "Assistente",
    personality: "cordial_formal",
    base_prompt: "",
    never_do_list: [] as string[],
    allowed_stages: [] as string[],
    allowed_channels: ["whatsapp", "email", "sms"],
    max_debt_value_for_ai: 50000,
    auto_activate_for_new_cases: false,
    ai_can_initiate: true,
    max_discount_upfront: 15,
    max_discount_installment: 10,
    max_installments: 12,
    max_entry_days: 30,
    min_confidence_threshold: 70,
    max_turns_without_progress: 5,
    max_turns_per_session: 15,
    max_session_minutes: 30,
    irritation_sensitivity: "medium",
    legal_risk_sensitivity: "high",
    status: "staging",
  });

  const [dispatch, setDispatch] = useState<AutoDispatchState>(DEFAULT_DISPATCH);
  const [neverDoInput, setNeverDoInput] = useState("");

  useEffect(() => {
    if (config) {
      const c = config as any;
      setForm({
        agent_name: c.agent_name || "Assistente",
        personality: c.personality || "cordial_formal",
        base_prompt: c.base_prompt || "",
        never_do_list: c.never_do_list || [],
        allowed_stages: c.allowed_stages || [],
        allowed_channels: c.allowed_channels || ["whatsapp", "email", "sms"],
        max_debt_value_for_ai: c.max_debt_value_for_ai || 50000,
        auto_activate_for_new_cases: c.auto_activate_for_new_cases || false,
        ai_can_initiate: c.ai_can_initiate ?? true,
        max_discount_upfront: c.max_discount_upfront || 15,
        max_discount_installment: c.max_discount_installment || 10,
        max_installments: c.max_installments || 12,
        max_entry_days: c.max_entry_days || 30,
        min_confidence_threshold: c.min_confidence_threshold || 70,
        max_turns_without_progress: c.max_turns_without_progress || 5,
        max_turns_per_session: c.max_turns_per_session || 15,
        max_session_minutes: c.max_session_minutes || 30,
        irritation_sensitivity: c.irritation_sensitivity || "medium",
        legal_risk_sensitivity: c.legal_risk_sensitivity || "high",
        status: c.status || "staging",
      });
    }
  }, [config]);

  const handleSave = () => saveConfig.mutate(form);

  const addNeverDo = () => {
    if (neverDoInput.trim()) {
      setForm((f) => ({ ...f, never_do_list: [...f.never_do_list, neverDoInput.trim()] }));
      setNeverDoInput("");
    }
  };

  const toggleStage = (stageId: string) => {
    setForm((f) => ({
      ...f,
      allowed_stages: f.allowed_stages.includes(stageId)
        ? f.allowed_stages.filter((s) => s !== stageId)
        : [...f.allowed_stages, stageId],
    }));
  };

  const toggleChannel = (ch: string) => {
    setForm((f) => ({
      ...f,
      allowed_channels: f.allowed_channels.includes(ch)
        ? f.allowed_channels.filter((c) => c !== ch)
        : [...f.allowed_channels, ch],
    }));
  };

  if (isLoading) {
    return (
      <AppLayout>
        <div className="space-y-4">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-64 w-full" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6 max-w-4xl">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <Bot className="h-6 w-6" /> Configuração do Agente de IA
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Comportamento, régua de cobrança e política de negociação do agente
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Badge variant={form.status === "active" ? "default" : form.status === "paused" ? "secondary" : "outline"}>
              {form.status === "active" ? "Ativo" : form.status === "paused" ? "Pausado" : "Homologação"}
            </Badge>
            <Button onClick={handleSave} disabled={saveConfig.isPending}>
              <Save className="h-4 w-4 mr-2" />
              {saveConfig.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </div>

        {/* ═══ SEÇÃO 1 — Identidade do Agente ═══ */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Bot className="h-4 w-4" /> Identidade do Agente
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4">
            <div>
              <Label>Nome do agente</Label>
              <Input value={form.agent_name} onChange={(e) => setForm((f) => ({ ...f, agent_name: e.target.value }))} />
            </div>
            <div>
              <Label>Personalidade</Label>
              <Select value={form.personality} onValueChange={(v) => setForm((f) => ({ ...f, personality: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="formal">Formal</SelectItem>
                  <SelectItem value="cordial_formal">Cordial-formal</SelectItem>
                  <SelectItem value="cordial">Cordial</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>Prompt base de identidade</Label>
              <Textarea
                value={form.base_prompt}
                onChange={(e) => setForm((f) => ({ ...f, base_prompt: e.target.value }))}
                rows={4}
                placeholder="Instruções adicionais para o agente..."
              />
            </div>
            <div className="col-span-2">
              <Label>O agente nunca deve:</Label>
              <div className="flex gap-2 mt-1">
                <Input
                  value={neverDoInput}
                  onChange={(e) => setNeverDoInput(e.target.value)}
                  placeholder="Ex: Mencionar processos judiciais"
                  onKeyDown={(e) => e.key === "Enter" && addNeverDo()}
                />
                <Button variant="outline" onClick={addNeverDo}>Adicionar</Button>
              </div>
              <div className="flex flex-wrap gap-1 mt-2">
                {form.never_do_list.map((item, i) => (
                  <Badge
                    key={i}
                    variant="destructive"
                    className="cursor-pointer"
                    onClick={() => setForm((f) => ({ ...f, never_do_list: f.never_do_list.filter((_, j) => j !== i) }))}
                  >
                    {item} ×
                  </Badge>
                ))}
              </div>
            </div>
            <div>
              <Label>Status</Label>
              <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="staging">Homologação</SelectItem>
                  <SelectItem value="active">Ativo</SelectItem>
                  <SelectItem value="paused">Pausado</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* ═══ SEÇÃO 2 & 3 — Disparo Automático + Régua de Cobrança ═══ */}
        <AutoDispatchSection state={dispatch} onChange={setDispatch} />

        {/* ═══ SEÇÃO 4 — Disparo Manual por Carteira ═══ */}
        <JuliaDispatchSection />

        {/* ═══ SEÇÃO 5 — Escopo de Atuação ═══ */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Settings className="h-4 w-4" /> Escopo de Atuação
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Limite de valor para IA (R$)</Label>
                <Input
                  type="number"
                  value={form.max_debt_value_for_ai}
                  onChange={(e) => setForm((f) => ({ ...f, max_debt_value_for_ai: Number(e.target.value) }))}
                />
                <p className="text-xs text-muted-foreground mt-1">Acima deste valor, handoff automático</p>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label>Ativar IA para novos casos</Label>
                  <Switch
                    checked={form.auto_activate_for_new_cases}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, auto_activate_for_new_cases: v }))}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <Label>IA pode iniciar contato</Label>
                  <Switch
                    checked={form.ai_can_initiate}
                    onCheckedChange={(v) => setForm((f) => ({ ...f, ai_can_initiate: v }))}
                  />
                </div>
              </div>
            </div>
            <Separator />
            <div>
              <Label className="mb-2 block">Estágios permitidos</Label>
              <div className="flex flex-wrap gap-1">
                {PIPELINE_STAGES.map((s) => (
                  <Badge
                    key={s.id}
                    variant={form.allowed_stages.includes(s.id) ? "default" : "outline"}
                    className="cursor-pointer text-xs"
                    onClick={() => toggleStage(s.id)}
                  >
                    {s.name}
                  </Badge>
                ))}
              </div>
            </div>
            <div>
              <Label className="mb-2 block">Canais habilitados</Label>
              <div className="flex gap-2">
                {["whatsapp", "email", "sms"].map((ch) => (
                  <Badge
                    key={ch}
                    variant={form.allowed_channels.includes(ch) ? "default" : "outline"}
                    className="cursor-pointer"
                    onClick={() => toggleChannel(ch)}
                  >
                    {ch}
                  </Badge>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ═══ SEÇÃO 7 — Limites de Confiança e Handoff ═══ */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" /> Limites de Confiança e Handoff
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4">
            <div>
              <Label>Limiar mín. de confiança</Label>
              <Input type="number" value={form.min_confidence_threshold} onChange={(e) => setForm((f) => ({ ...f, min_confidence_threshold: Number(e.target.value) }))} />
            </div>
            <div>
              <Label>Máx. turnos sem progresso</Label>
              <Input type="number" value={form.max_turns_without_progress} onChange={(e) => setForm((f) => ({ ...f, max_turns_without_progress: Number(e.target.value) }))} />
            </div>
            <div>
              <Label>Máx. turnos por sessão</Label>
              <Input type="number" value={form.max_turns_per_session} onChange={(e) => setForm((f) => ({ ...f, max_turns_per_session: Number(e.target.value) }))} />
            </div>
            <div>
              <Label>Tempo máx. sessão (min)</Label>
              <Input type="number" value={form.max_session_minutes} onChange={(e) => setForm((f) => ({ ...f, max_session_minutes: Number(e.target.value) }))} />
            </div>
            <div>
              <Label>Sensibilidade irritação</Label>
              <Select value={form.irritation_sensitivity} onValueChange={(v) => setForm((f) => ({ ...f, irritation_sensitivity: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Baixa</SelectItem>
                  <SelectItem value="medium">Média</SelectItem>
                  <SelectItem value="high">Alta</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Sensibilidade risco jurídico</Label>
              <Select value={form.legal_risk_sensitivity} onValueChange={(v) => setForm((f) => ({ ...f, legal_risk_sensitivity: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Baixa</SelectItem>
                  <SelectItem value="medium">Média</SelectItem>
                  <SelectItem value="high">Alta</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* ═══ SEÇÃO 8 — Limites Absolutos ═══ */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Shield className="h-4 w-4" /> Limites Absolutos (não configuráveis)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li className="flex items-start gap-2"><Badge variant="destructive" className="text-[10px] shrink-0">FIXO</Badge>IA nunca aprova exceções à política de negociação</li>
              <li className="flex items-start gap-2"><Badge variant="destructive" className="text-[10px] shrink-0">FIXO</Badge>IA nunca envia mensagens agressivas ou intimidadoras</li>
              <li className="flex items-start gap-2"><Badge variant="destructive" className="text-[10px] shrink-0">FIXO</Badge>IA nunca faz afirmações com implicação jurídica</li>
              <li className="flex items-start gap-2"><Badge variant="destructive" className="text-[10px] shrink-0">FIXO</Badge>Pedido de humano = handoff imediato e incondicional</li>
              <li className="flex items-start gap-2"><Badge variant="destructive" className="text-[10px] shrink-0">FIXO</Badge>Toda ação da IA registrada com rastreabilidade completa</li>
              <li className="flex items-start gap-2"><Badge variant="destructive" className="text-[10px] shrink-0">FIXO</Badge>Resposta gerada validada contra lista de termos proibidos</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
