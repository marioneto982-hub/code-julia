import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Check, ChevronRight, Building2, Shield, Bot, Users, Briefcase, CheckCircle2 } from "lucide-react";

const STEPS = [
  { id: "company", label: "Dados da Empresa", icon: Building2 },
  { id: "policy", label: "Política de Cobrança", icon: Shield },
  { id: "approval", label: "Alçadas de Aprovação", icon: Shield },
  { id: "ai", label: "Agente de IA", icon: Bot },
  { id: "users", label: "Usuários Iniciais", icon: Users },
  { id: "portfolio", label: "Primeira Carteira", icon: Briefcase },
  { id: "verify", label: "Verificação", icon: CheckCircle2 },
];

export default function SetupPage() {
  const [currentStep, setCurrentStep] = useState(0);
  const [completed, setCompleted] = useState<Record<string, boolean>>({});

  const markComplete = () => {
    setCompleted(prev => ({ ...prev, [STEPS[currentStep].id]: true }));
    if (currentStep < STEPS.length - 1) setCurrentStep(currentStep + 1);
  };

  const completedCount = Object.values(completed).filter(Boolean).length;

  return (
    <AppLayout>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Setup Inicial</h1>
          <p className="text-sm text-muted-foreground mt-1">Configure o sistema para iniciar a operação</p>
        </div>

        <div className="flex gap-2 flex-wrap">
          {STEPS.map((step, i) => {
            const Icon = step.icon;
            const isDone = completed[step.id];
            const isCurrent = i === currentStep;
            return (
              <button
                key={step.id}
                onClick={() => setCurrentStep(i)}
                className={`flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors ${
                  isCurrent ? "bg-primary text-primary-foreground" :
                  isDone ? "bg-accent/10 text-accent-foreground" : "bg-muted text-muted-foreground"
                }`}
              >
                {isDone ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                <span className="hidden md:inline">{step.label}</span>
                <span className="md:hidden">{i + 1}</span>
              </button>
            );
          })}
        </div>

        <Badge variant="outline" className="text-xs">{completedCount}/{STEPS.length} etapas concluídas</Badge>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{STEPS[currentStep].label}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {currentStep === 0 && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div><Label>Nome da Empresa</Label><Input placeholder="Razão social" /></div>
                  <div><Label>CNPJ</Label><Input placeholder="00.000.000/0000-00" /></div>
                  <div><Label>Endereço</Label><Input placeholder="Endereço completo" /></div>
                  <div><Label>Contato Principal</Label><Input placeholder="Email do administrador" /></div>
                </div>
                <div><Label>Fuso Horário</Label><Input defaultValue="America/Sao_Paulo" /></div>
              </>
            )}
            {currentStep === 1 && (
              <div className="grid grid-cols-2 gap-4">
                <div><Label>Janela de Execução — Início</Label><Input type="time" defaultValue="08:00" /></div>
                <div><Label>Janela de Execução — Fim</Label><Input type="time" defaultValue="20:00" /></div>
                <div><Label>Máx. WhatsApp/dia</Label><Input type="number" defaultValue="3" /></div>
                <div><Label>Máx. Email/dia</Label><Input type="number" defaultValue="2" /></div>
                <div><Label>Máx. SMS/dia</Label><Input type="number" defaultValue="2" /></div>
                <div><Label>Máx. tentativas/semana</Label><Input type="number" defaultValue="5" /></div>
              </div>
            )}
            {currentStep === 2 && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Configure as alçadas de aprovação por tipo de ação</p>
                {["Desconto acima do limite", "Acordo fora da política", "Fechamento forçado"].map(t => (
                  <div key={t} className="flex items-center justify-between p-3 border rounded-md">
                    <span className="text-sm">{t}</span>
                    <div className="flex gap-2 items-center">
                      <Label className="text-xs">Prazo (h):</Label>
                      <Input type="number" defaultValue="48" className="w-20 h-8" />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {currentStep === 3 && (
              <div className="grid grid-cols-2 gap-4">
                <div><Label>Nome do Agente</Label><Input defaultValue="Assistente RecuperaCRM" /></div>
                <div><Label>Personalidade</Label><Input defaultValue="professional" /></div>
                <div><Label>Máx. Desconto à Vista (%)</Label><Input type="number" defaultValue="15" /></div>
                <div><Label>Máx. Parcelas</Label><Input type="number" defaultValue="12" /></div>
                <p className="col-span-2 text-xs text-muted-foreground">O agente será iniciado em modo mock — sem envios reais.</p>
              </div>
            )}
            {currentStep === 4 && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Convide pelo menos um billing_manager e um supervisor</p>
                {["Billing Manager", "Supervisor"].map(role => (
                  <div key={role} className="flex gap-3 items-end">
                    <div className="flex-1"><Label>{role} — Email</Label><Input placeholder="email@empresa.com" /></div>
                    <div className="flex-1"><Label>Nome completo</Label><Input placeholder="Nome" /></div>
                  </div>
                ))}
              </div>
            )}
            {currentStep === 5 && (
              <div className="grid grid-cols-2 gap-4">
                <div><Label>Nome da Carteira</Label><Input placeholder="Carteira Principal" /></div>
                <div><Label>Credor</Label><Input placeholder="Nome do credor" /></div>
                <div className="col-span-2"><Label>Descrição</Label><Input placeholder="Descrição da carteira" /></div>
              </div>
            )}
            {currentStep === 6 && (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">Verifique se todas as configurações obrigatórias foram concluídas</p>
                {STEPS.slice(0, -1).map(s => (
                  <div key={s.id} className="flex items-center gap-3 p-2">
                    {completed[s.id] ?
                      <Check className="h-4 w-4 text-green-600" /> :
                      <div className="h-4 w-4 rounded-full border-2 border-muted-foreground" />
                    }
                    <span className={`text-sm ${completed[s.id] ? "text-foreground" : "text-muted-foreground"}`}>{s.label}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-between pt-4 border-t">
              <Button variant="outline" onClick={() => setCurrentStep(Math.max(0, currentStep - 1))} disabled={currentStep === 0}>
                Anterior
              </Button>
              <Button onClick={markComplete} className="gap-1.5">
                {currentStep === STEPS.length - 1 ? "Concluir Setup" : "Salvar e Avançar"}
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
