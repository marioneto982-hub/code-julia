import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Webhook, Plus, TestTube, Send } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";

const WEBHOOK_EVENTS = [
  { value: "case.payment_confirmed", label: "Pagamento confirmado" },
  { value: "case.agreement_formalized", label: "Acordo formalizado" },
  { value: "case.agreement_completed", label: "Acordo quitado" },
  { value: "case.agreement_broken", label: "Acordo quebrado" },
  { value: "case.closed_recovered", label: "Caso encerrado com recuperação" },
  { value: "case.closed_no_recovery", label: "Caso encerrado sem recuperação" },
  { value: "promise.registered", label: "Promessa registrada" },
  { value: "promise.broken", label: "Promessa quebrada" },
  { value: "boleto.issued", label: "Boleto emitido" },
  { value: "boleto.paid", label: "Boleto pago" },
];

export default function WebhooksPage() {
  const { toast } = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [webhookName, setWebhookName] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [selectedEvents, setSelectedEvents] = useState<string[]>([]);

  const createWebhook = () => {
    if (!webhookName || !webhookUrl || selectedEvents.length === 0) {
      toast({ title: "Erro", description: "Preencha todos os campos", variant: "destructive" });
      return;
    }
    toast({ title: "Webhook criado com sucesso!" });
    setShowCreate(false);
    setWebhookName("");
    setWebhookUrl("");
    setSelectedEvents([]);
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Webhooks de Saída</h1>
            <p className="text-muted-foreground">Notifique credores automaticamente sobre eventos do sistema</p>
          </div>
          <Dialog open={showCreate} onOpenChange={setShowCreate}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" />Criar Webhook</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Criar Webhook de Saída</DialogTitle>
                <DialogDescription>Configure um endpoint para receber eventos do RecuperaCRM.</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <Label>Nome</Label>
                  <Input value={webhookName} onChange={e => setWebhookName(e.target.value)} placeholder="Ex: Webhook Credor ABC" />
                </div>
                <div>
                  <Label>URL de destino</Label>
                  <Input value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)} placeholder="https://api.credor.com/webhooks" />
                </div>
                <div>
                  <Label>Eventos</Label>
                  <div className="space-y-2 mt-2 max-h-48 overflow-y-auto">
                    {WEBHOOK_EVENTS.map(e => (
                      <div key={e.value} className="flex items-center gap-2">
                        <Checkbox
                          checked={selectedEvents.includes(e.value)}
                          onCheckedChange={(c) => setSelectedEvents(prev => c ? [...prev, e.value] : prev.filter(x => x !== e.value))}
                        />
                        <span className="text-sm">{e.label}</span>
                        <Badge variant="outline" className="text-2xs ml-auto">{e.value}</Badge>
                      </div>
                    ))}
                  </div>
                </div>
                <Button className="w-full" onClick={createWebhook}>Criar Webhook</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Webhook className="h-5 w-5" />Webhooks Configurados</CardTitle>
            <CardDescription>Endpoints que recebem notificações de eventos do sistema</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-center py-12 text-muted-foreground">
              <Webhook className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p>Nenhum webhook configurado</p>
              <p className="text-sm">Crie um webhook para notificar credores sobre eventos</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Validação HMAC</CardTitle>
            <CardDescription>Como o credor deve validar a assinatura dos webhooks</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">Cada webhook inclui os headers:</p>
            <code className="block bg-muted p-3 rounded text-xs font-mono">
              X-RecuperaCRM-Signature: sha256={"<hmac_hex>"}{"\n"}
              X-RecuperaCRM-Timestamp: {"<unix_timestamp>"}
            </code>
            <p className="text-sm text-muted-foreground mt-4">Validação (Node.js):</p>
            <pre className="bg-muted p-3 rounded text-xs font-mono overflow-x-auto">{`const crypto = require('crypto');
const expected = crypto
  .createHmac('sha256', SECRET)
  .update(timestamp + '.' + body)
  .digest('hex');
const valid = signature === 'sha256=' + expected;`}</pre>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
