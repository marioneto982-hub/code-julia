import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Settings, Shield, Clock, MessageSquare, Bell, Scale, Users } from "lucide-react";

export default function SettingsPage() {
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Configurações</h1>
          <p className="text-sm text-muted-foreground mt-1">Políticas de cobrança, integrações e parâmetros do sistema</p>
        </div>

        <Tabs defaultValue="policies" className="space-y-4">
          <TabsList>
            <TabsTrigger value="policies" className="gap-1.5"><Scale className="h-3.5 w-3.5" /> Políticas</TabsTrigger>
            <TabsTrigger value="channels" className="gap-1.5"><MessageSquare className="h-3.5 w-3.5" /> Canais</TabsTrigger>
            <TabsTrigger value="approvals" className="gap-1.5"><Shield className="h-3.5 w-3.5" /> Aprovações</TabsTrigger>
            <TabsTrigger value="notifications" className="gap-1.5"><Bell className="h-3.5 w-3.5" /> Notificações</TabsTrigger>
          </TabsList>

          <TabsContent value="policies" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Clock className="h-4 w-4" /> Horários de Cobrança
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs">Início (seg-sex)</Label>
                    <Input type="time" defaultValue="08:00" className="h-9" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Fim (seg-sex)</Label>
                    <Input type="time" defaultValue="20:00" className="h-9" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Início (sábado)</Label>
                    <Input type="time" defaultValue="08:00" className="h-9" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Fim (sábado)</Label>
                    <Input type="time" defaultValue="14:00" className="h-9" />
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Bloquear cobrança aos domingos e feriados</Label>
                  <Switch defaultChecked />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Limites de Contato</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs">Máximo de contatos/dia por devedor</Label>
                    <Input type="number" defaultValue="3" className="h-9" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Intervalo mínimo entre contatos (horas)</Label>
                    <Input type="number" defaultValue="24" className="h-9" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Valor mínimo para cobrança ativa (R$)</Label>
                    <Input type="number" defaultValue="100" className="h-9" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Prazo de prescrição padrão (anos)</Label>
                    <Input type="number" defaultValue="5" className="h-9" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Negociação</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label className="text-xs">Desconto máximo sem aprovação (%)</Label>
                    <Input type="number" defaultValue="20" className="h-9" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Parcelas máximas sem aprovação</Label>
                    <Input type="number" defaultValue="12" className="h-9" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Prazo de expiração da proposta (horas)</Label>
                    <Input type="number" defaultValue="72" className="h-9" />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-xs">Dias para quebra de acordo por inadimplência</Label>
                    <Input type="number" defaultValue="15" className="h-9" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="channels" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Canais Habilitados</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {[
                  { name: 'WhatsApp', desc: 'Canal principal de cobrança', enabled: true },
                  { name: 'E-mail', desc: 'Canal complementar', enabled: true },
                  { name: 'Telefone', desc: 'Registro de ligações', enabled: true },
                  { name: 'SMS', desc: 'Mensagens curtas', enabled: false },
                ].map((ch) => (
                  <div key={ch.name} className="flex items-center justify-between py-2">
                    <div>
                      <p className="text-sm font-medium">{ch.name}</p>
                      <p className="text-xs text-muted-foreground">{ch.desc}</p>
                    </div>
                    <Switch defaultChecked={ch.enabled} />
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Autonomia da IA</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {[
                  { name: 'Responder dúvidas automaticamente', enabled: true },
                  { name: 'Enviar propostas padrão', enabled: true },
                  { name: 'Aceitar contrapropostas dentro da faixa', enabled: false },
                  { name: 'Escalar automaticamente após 3 tentativas', enabled: true },
                ].map((rule) => (
                  <div key={rule.name} className="flex items-center justify-between py-2">
                    <p className="text-sm">{rule.name}</p>
                    <Switch defaultChecked={rule.enabled} />
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="approvals" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Ações que Exigem Aprovação</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {[
                  { name: 'Desconto acima do threshold', enabled: true },
                  { name: 'Parcelamento acima do limite', enabled: true },
                  { name: 'Baixa manual de dívida', enabled: true },
                  { name: 'Exclusão de devedor', enabled: true },
                  { name: 'Alteração de dados sensíveis', enabled: true },
                  { name: 'Geração de confissão de dívida', enabled: false },
                ].map((rule) => (
                  <div key={rule.name} className="flex items-center justify-between py-2">
                    <p className="text-sm">{rule.name}</p>
                    <Switch defaultChecked={rule.enabled} />
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notifications" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-semibold">Notificações</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {[
                  { name: 'Aprovação pendente', enabled: true },
                  { name: 'Pagamento recebido', enabled: true },
                  { name: 'Escalação de IA para humano', enabled: true },
                  { name: 'Acordo próximo do vencimento', enabled: true },
                  { name: 'Acordo quebrado', enabled: true },
                ].map((notif) => (
                  <div key={notif.name} className="flex items-center justify-between py-2">
                    <p className="text-sm">{notif.name}</p>
                    <Switch defaultChecked={notif.enabled} />
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <div className="flex justify-end">
          <Button className="gap-2"><Settings className="h-4 w-4" /> Salvar Configurações</Button>
        </div>
      </div>
    </AppLayout>
  );
}
