import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, XCircle, Eye, EyeOff, TestTube, Save, CreditCard, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { normalizeAsaasConnectionResult } from "@/lib/payments/asaasConnection";

// Asaas API keys start with $aact_ (sandbox) or $aact_ (prod), followed by alphanumeric chars
const asaasKeyPattern = /^\$aact_[A-Za-z0-9_-]+$/;

const paymentSchema = z.object({
  apiKey: z.union([
    z.literal(""),
    z.string().regex(asaasKeyPattern, "Formato inválido. Chaves Asaas começam com $aact_"),
  ]),
  webhookSecret: z.string().max(200, "Máximo 200 caracteres"),
});
type PaymentForm = z.infer<typeof paymentSchema>;

export default function PaymentSettingsPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const tenantId = profile?.tenant_id;

  const [isProduction, setIsProduction] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<"success" | "error" | null>(null);

  const form = useForm<PaymentForm>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { apiKey: "", webhookSecret: "" },
  });

  const { data: config, isLoading, isError, error } = useQuery({
    queryKey: ["payment-config", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data, error } = await supabase
        .from("tenant_payment_config" as any)
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("ativo", true)
        .maybeSingle();
      if (error) throw error;
      if (data) {
        setIsProduction((data as any).ambiente === "producao");
        form.setValue("webhookSecret", (data as any).webhook_secret || "");
      }
      return data;
    },
    enabled: !!tenantId,
  });

  const saveMutation = useMutation({
    mutationFn: async (values: PaymentForm) => {
      if (!tenantId) throw new Error("Tenant não encontrado");
      const trimmedKey = values.apiKey?.trim() || "";
      if (!trimmedKey && !config) throw new Error("API Key é obrigatória para o primeiro cadastro");

      const { data: sessionWrap } = await supabase.auth.getSession();
      const accessToken = sessionWrap.session?.access_token;
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const { data, error } = await supabase.functions.invoke("save-payment-credentials", {
        body: {
          action: "save_asaas",
          api_key: trimmedKey || undefined,
          ambiente: isProduction ? "producao" : "sandbox",
          webhook_secret: values.webhookSecret,
          ...((config as any)?.id ? { existing_id: (config as any).id as string } : {}),
        },
        headers,
      });
      const res = data as { ok?: boolean; error?: string } | null;
      if (res?.ok === false) throw new Error(res.error ?? "Erro ao salvar");
      if (error) throw new Error(res?.error ?? error.message);
    },
    onSuccess: () => {
      toast.success("Configuração salva com sucesso");
      form.setValue("apiKey", "");
      queryClient.invalidateQueries({ queryKey: ["payment-config"] });
    },
    onError: (err: Error) => toast.error(err.message || "Erro ao salvar configuração"),
  });

  const handleSave = form.handleSubmit((values) => saveMutation.mutate(values));

  const handleTest = async () => {
    const apiKey = form.getValues("apiKey").trim();
    if (!apiKey && !config) {
      toast.error("Insira uma API Key primeiro");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const { data: sessionWrap } = await supabase.auth.getSession();
      const accessToken = sessionWrap.session?.access_token;
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const { data, error } = await supabase.functions.invoke("integration-hub", {
        body: {
          action: "test_asaas",
          api_key: apiKey || undefined,
          ambiente: isProduction ? "producao" : "sandbox",
        },
        headers,
      });
      const feedback = normalizeAsaasConnectionResult(data, error);
      setTestResult(feedback.status);
      if (feedback.status === "success") toast.success(feedback.message);
      else toast.error(feedback.message);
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
            {isLoading ? (
              <div className="text-center py-8 text-muted-foreground">Carregando configuração...</div>
            ) : isError ? (
              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-4 text-destructive flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span className="text-sm">{(error as Error)?.message || "Erro ao carregar configuração de pagamentos."}</span>
              </div>
            ) : null}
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
              <Label htmlFor="apiKey">API Key do Asaas</Label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    id="apiKey"
                    type={showApiKey ? "text" : "password"}
                    placeholder={config ? "••••••••••• (chave salva)" : "Cole sua API Key aqui ($aact_...)"}
                    {...form.register("apiKey")}
                    aria-describedby={form.formState.errors.apiKey ? "apiKey-error" : undefined}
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
              {form.formState.errors.apiKey && (
                <p id="apiKey-error" className="text-sm text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {form.formState.errors.apiKey.message}
                </p>
              )}
              {config && !form.formState.errors.apiKey && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckCircle className="h-3 w-3 text-green-600" /> Chave configurada
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="webhookSecret">Webhook Secret</Label>
              <div className="relative">
                <Input
                  id="webhookSecret"
                  type={showSecret ? "text" : "password"}
                  placeholder="Secret para validar webhooks do Asaas"
                  {...form.register("webhookSecret")}
                  aria-describedby={form.formState.errors.webhookSecret ? "webhookSecret-error" : undefined}
                />
                <Button
                  type="button" variant="ghost" size="icon"
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                  onClick={() => setShowSecret(!showSecret)}
                >
                  {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              {form.formState.errors.webhookSecret && (
                <p id="webhookSecret-error" className="text-sm text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {form.formState.errors.webhookSecret.message}
                </p>
              )}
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

            <div className="border-t pt-4 space-y-2">
              <Button onClick={handleSave} disabled={saveMutation.isPending}>
                <Save className="h-4 w-4 mr-2" />
                {saveMutation.isPending ? "Salvando..." : "Salvar Configuração"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Se a emissão no Asaas reclamar de credencial, salve de novo colando a API Key — alterar só o webhook não
                recriptografa a chave armazenada.
              </p>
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
