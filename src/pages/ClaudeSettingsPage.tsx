import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle, Eye, EyeOff, TestTube, Save, Bot, AlertTriangle, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

// Anthropic API keys start with "sk-ant-"
const anthropicKeyPattern = /^sk-ant-[A-Za-z0-9_-]+$/;

const SUPPORTED_MODELS = [
  { value: "claude-sonnet-4-20250514", label: "Claude Sonnet 4 (Recomendado)" },
  { value: "claude-opus-4-20250514", label: "Claude Opus 4 (Alta capacidade)" },
  { value: "claude-haiku-4-20250514", label: "Claude Haiku 4 (Rápido / econômico)" },
];

const claudeSchema = z.object({
  apiKey: z.union([
    z.literal(""),
    z.string().regex(anthropicKeyPattern, "Formato inválido. Chaves Anthropic começam com sk-ant-"),
  ]),
  model: z.string().min(1, "Selecione um modelo"),
});
type ClaudeForm = z.infer<typeof claudeSchema>;

export default function ClaudeSettingsPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const tenantId = profile?.tenant_id;

  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<"success" | "error" | null>(null);

  const form = useForm<ClaudeForm>({
    resolver: zodResolver(claudeSchema),
    defaultValues: { apiKey: "", model: "claude-sonnet-4-20250514" },
  });

  const { data: config, isLoading, isError, error } = useQuery({
    queryKey: ["claude-config", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data: sessionWrap } = await supabase.auth.getSession();
      const accessToken = sessionWrap.session?.access_token;
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
      const { data, error } = await supabase.functions.invoke("save-payment-credentials", {
        body: { action: "get_anthropic_status" },
        headers,
      });
      if (error) throw new Error((data as any)?.error ?? error.message);
      if (data && !(data as any).ok) throw new Error((data as any).error ?? "Erro ao carregar configuração");
      if (data?.model) form.setValue("model", data.model);
      return data as { configured: boolean; model: string | null; updatedAt: string | null; existingId: string | null };
    },
    enabled: !!tenantId,
  });

  const saveMutation = useMutation({
    mutationFn: async (values: ClaudeForm) => {
      if (!tenantId) throw new Error("Tenant não encontrado");
      if (!values.apiKey && !config?.configured) {
        throw new Error("Chave da API é obrigatória para o primeiro cadastro");
      }

      const { data: sessionWrap } = await supabase.auth.getSession();
      const accessToken = sessionWrap.session?.access_token;
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const { data, error } = await supabase.functions.invoke("save-payment-credentials", {
        body: {
          action: "save_anthropic",
          api_key: values.apiKey || undefined,
          model: values.model,
          existing_id: config?.existingId ?? undefined,
        },
        headers,
      });
      if (error) throw new Error((data as any)?.error ?? error.message);
      if (data && !(data as any).ok) throw new Error((data as any).error ?? "Erro ao salvar");
    },
    onSuccess: () => {
      toast.success("Configuração Claude salva com sucesso");
      form.setValue("apiKey", "");
      setTestResult(null);
      queryClient.invalidateQueries({ queryKey: ["claude-config"] });
    },
    onError: (err: Error) => toast.error(err.message || "Erro ao salvar"),
  });

  const handleSave = form.handleSubmit((values) => saveMutation.mutate(values));

  const handleTest = async () => {
    const apiKey = form.getValues("apiKey");
    const model = form.getValues("model");
    if (!apiKey && !config?.configured) {
      toast.error("Insira a chave da API primeiro");
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const useNewKey = !!apiKey;

      const { data: sessionWrap } = await supabase.auth.getSession();
      const accessToken = sessionWrap.session?.access_token;
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const { data, error } = await supabase.functions.invoke("save-payment-credentials", {
        body: {
          action: "test_anthropic",
          ...(useNewKey ? { api_key: apiKey } : {}),
          model,
        },
        headers,
      });

      const ok = !error && (data as any)?.ok && (data as any)?.test_passed;
      setTestResult(ok ? "success" : "error");
      toast[ok ? "success" : "error"](ok ? "✅ Conexão com Claude OK" : "❌ Falha na conexão");
    } catch {
      setTestResult("error");
      toast.error("❌ Erro ao testar");
    } finally {
      setTesting(false);
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6 max-w-2xl">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <Bot className="h-6 w-6" /> Configuração Claude (Anthropic)
          </h1>
          <p className="text-muted-foreground mt-1">
            Configure a chave de acesso ao modelo Claude para análise de documentos
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Credenciais da API Anthropic</CardTitle>
            <CardDescription>
              A chave será criptografada e armazenada com segurança. Obtenha sua chave em{" "}
              <a
                href="https://console.anthropic.com/settings/keys"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
              >
                console.anthropic.com <ExternalLink className="h-3 w-3" />
              </a>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {isError && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-4 text-destructive flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span className="text-sm">{(error as Error)?.message || "Erro ao carregar configuração."}</span>
              </div>
            )}

            {!isLoading && config?.configured && (
              <div className="rounded-lg border border-green-200 bg-green-50 p-4 flex items-center gap-2 text-green-800">
                <CheckCircle className="h-4 w-4 shrink-0" />
                <div className="text-sm">
                  <span className="font-medium">Chave configurada</span>
                  {config.updatedAt && (
                    <span className="text-green-600 ml-2">
                      · Atualizada em {new Date(config.updatedAt).toLocaleDateString("pt-BR")}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="apiKey">Chave da API Anthropic</Label>
              <div className="relative">
                <Input
                  id="apiKey"
                  type={showKey ? "text" : "password"}
                  placeholder={config?.configured ? "sk-ant-••••••••••• (chave salva)" : "sk-ant-api03-..."}
                  {...form.register("apiKey")}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                  onClick={() => setShowKey(!showKey)}
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              {form.formState.errors.apiKey && (
                <p className="text-sm text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {form.formState.errors.apiKey.message}
                </p>
              )}
              {config?.configured && (
                <p className="text-xs text-muted-foreground">
                  Deixe em branco para manter a chave atual. Preencha apenas para atualizar.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="model">Modelo Claude</Label>
              <Select
                value={form.watch("model")}
                onValueChange={(v) => form.setValue("model", v)}
              >
                <SelectTrigger id="model">
                  <SelectValue placeholder="Selecione o modelo" />
                </SelectTrigger>
                <SelectContent>
                  {SUPPORTED_MODELS.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex gap-3 flex-wrap">
              <Button variant="outline" onClick={handleTest} disabled={testing || isLoading}>
                <TestTube className="h-4 w-4 mr-2" />
                {testing ? "Testando..." : "Testar conexão"}
              </Button>
              {testResult && (
                <Badge
                  variant={testResult === "success" ? "default" : "destructive"}
                  className="self-center"
                >
                  {testResult === "success" ? "✅ Conexão OK" : "❌ Falha"}
                </Badge>
              )}
            </div>

            <div className="border-t pt-4">
              <Button onClick={handleSave} disabled={saveMutation.isPending || isLoading}>
                <Save className="h-4 w-4 mr-2" />
                {saveMutation.isPending ? "Salvando..." : "Salvar Configuração"}
              </Button>
            </div>

            <div className="bg-muted/50 rounded-lg p-4 space-y-2 text-sm">
              <p className="font-medium">Onde a chave Claude é utilizada:</p>
              <ul className="space-y-1 text-muted-foreground list-disc list-inside text-xs">
                <li>Análise de documentos (RG, CNH, CPF) enviados pelos devedores</li>
                <li>Extração estruturada de dados de PDFs</li>
              </ul>
              <p className="text-xs text-muted-foreground mt-2">
                A chave por tenant tem prioridade sobre a variável de ambiente global{" "}
                <code className="bg-background px-1 rounded">ANTHROPIC_API_KEY</code>.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
