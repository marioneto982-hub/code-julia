import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, XCircle, Eye, EyeOff, TestTube, Save, CreditCard } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export default function PaymentSettingsPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const tenantId = profile?.tenant_id;

  const [apiKey, setApiKey] = useState("");
  const [webhookSecret, setWebhookSecret] = useState("");
  const [isProduction, setIsProduction] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<"success" | "error" | null>(null);

  const { data: config, isLoading } = useQuery({
    queryKey: ["payment-config", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await supabase
        .from("tenant_payment_config" as any)
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("ativo", true)
        .maybeSingle();
      if (data) {
        setIsProduction((data as any).ambiente === "producao");
        setWebhookSecret((data as any).webhook_secret || "");
      }
      return data;
    },
    enabled: !!tenantId,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Tenant não encontrado");
      const payload: any = {
        tenant_id: tenantId,
        gateway: "asaas",
        ambiente: isProduction ? "producao" : "sandbox",
        webhook_secret: webhookSecret,
        ativo: true,
        atualizado_em: new Date().toISOString(),
      };
      if (apiKey) {
        // Encrypt via edge function or RPC
        const { data: encrypted } = await supabase.rpc("encrypt_api_key" as any, { plain_key: apiKey });
        payload.api_key_encrypted = encrypted;
      }
      if (config) {
        await supabase.from("tenant_payment_config" as any).update(payload).eq("id", (config as any).id);
      } else {
        payload.criado_em = new Date().toISOString();
        await supabase.from("tenant_payment_config" as any).insert(payload);
      }
    },
    onSuccess: () => {
      toast.success("Configuração salva com sucesso");
      setApiKey("");
      queryClient.invalidateQueries({ queryKey: ["payment-config"] });
    },
    onError: () => toast.error("Erro ao salvar configuração"),
  });

  const handleTest = async () => {
    if (!apiKey && !config) {
      toast.error("Insira uma API Key primeiro");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const baseUrl = isProduction ? "https://api.asaas.com/v3" : "https://sandbox.asaas.com/api/v3";
      const key = apiKey || "saved";
      // Test via edge function to avoid CORS
      const { data, error } = await supabase.functions.invoke("integration-hub", {
        body: { action: "test_asaas", api_key: apiKey, ambiente: isProduction ? "producao" : "sandbox", tenant_id: tenantId },
      });
      setTestResult(error ? "error" : "success");
      if (error) toast.error("❌ Chave inválida ou erro de conexão");
      else toast.success("✅ Conexão estabelecida com sucesso");
    } catch {
      setTestResult("error");
      toast.error("❌ Erro ao testar conexão");
    } finally {
      setTesting(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-2xl">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <CreditCard className="h-6 w-6" /> Configuração de Pagamentos
          </h1>
          <p className="text-muted-foreground mt-1">Configure a integração com o gateway de pagamento Asaas</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Gateway Asaas</CardTitle>
            <CardDescription>Configure as credenciais de acesso à API do Asaas para processar pagamentos PIX.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-base">Ambiente</Label>
                <p className="text-sm text-muted-foreground">
                  {isProduction ? "Produção — transações reais" : "Sandbox — ambiente de testes"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Sandbox</span>
                <Switch checked={isProduction} onCheckedChange={setIsProduction} />
                <span className="text-sm text-muted-foreground">Produção</span>
              </div>
            </div>

            <div className="space-y-2">
              <Label>API Key do Asaas</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    type={showApiKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={config ? "••••••••••• (chave salva)" : "Cole sua API Key aqui"}
                  />
                  <Button
                    type="button" variant="ghost" size="icon"
                    className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                    onClick={() => setShowApiKey(!showApiKey)}
                  >
                    {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
              {config && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckCircle className="h-3 w-3 text-green-600" /> Chave configurada
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Webhook Secret</Label>
              <div className="relative">
                <Input
                  type={showSecret ? "text" : "password"}
                  value={webhookSecret}
                  onChange={(e) => setWebhookSecret(e.target.value)}
                  placeholder="Secret para validar webhooks do Asaas"
                />
                <Button
                  type="button" variant="ghost" size="icon"
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                  onClick={() => setShowSecret(!showSecret)}
                >
                  {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
            </div>

            <div className="flex gap-3">
              <Button variant="outline" onClick={handleTest} disabled={testing}>
                <TestTube className="h-4 w-4 mr-2" />
                {testing ? "Testando..." : "Testar conexão"}
              </Button>
              {testResult && (
                <Badge variant={testResult === "success" ? "default" : "destructive"} className="self-center">
                  {testResult === "success" ? "✅ Conexão OK" : "❌ Falha"}
                </Badge>
              )}
            </div>

            <div className="border-t pt-4">
              <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                <Save className="h-4 w-4 mr-2" />
                {saveMutation.isPending ? "Salvando..." : "Salvar Configuração"}
              </Button>
            </div>

            <div className="bg-muted/50 rounded-lg p-4 space-y-2">
              <p className="text-sm font-medium">URL do Webhook para configurar no Asaas:</p>
              <code className="block bg-background p-2 rounded text-xs font-mono break-all border">
                {`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/payment-webhook`}
              </code>
              <p className="text-xs text-muted-foreground">Configure esta URL no painel do Asaas em Integrações → Webhooks</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
