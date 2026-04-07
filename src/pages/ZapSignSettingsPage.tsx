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
import { CheckCircle, Eye, EyeOff, TestTube, Save, PenTool, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

const zapSignSchema = z.object({
  token: z.string(), // optional when config already exists — validated contextually in mutationFn
  emailEmpresa: z
    .string()
    .min(1, "E-mail do signatário é obrigatório")
    .email("Formato de e-mail inválido"),
  nomeEmpresa: z
    .string()
    .min(2, "Nome da empresa é obrigatório (mínimo 2 caracteres)")
    .max(100, "Máximo 100 caracteres"),
});
type ZapSignForm = z.infer<typeof zapSignSchema>;

export default function ZapSignSettingsPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const tenantId = profile?.tenant_id;

  const [showToken, setShowToken] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<"success" | "error" | null>(null);

  const form = useForm<ZapSignForm>({
    resolver: zodResolver(zapSignSchema),
    defaultValues: { token: "", emailEmpresa: "", nomeEmpresa: "" },
  });

  const { data: config, isError, error } = useQuery({
    queryKey: ["zapsign-config", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data, error } = await supabase
        .from("tenant_zapsign_config" as any)
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("ativo", true)
        .maybeSingle();
      if (error) throw error;
      if (data) {
        form.setValue("emailEmpresa", (data as any).email_empresa || "");
        form.setValue("nomeEmpresa", (data as any).nome_empresa || "");
      }
      return data;
    },
    enabled: !!tenantId,
  });

  const saveMutation = useMutation({
    mutationFn: async (values: ZapSignForm) => {
      if (!tenantId) throw new Error("Tenant não encontrado");
      if (!values.token && !config) throw new Error("Token ZapSign é obrigatório para o primeiro cadastro");

      const { data: sessionWrap } = await supabase.auth.getSession();
      const accessToken = sessionWrap.session?.access_token;
      const headers: Record<string, string> = {};
      if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

      const { data, error } = await supabase.functions.invoke("save-payment-credentials", {
        body: {
          action: "save_zapsign",
          token: values.token || undefined,
          email_empresa: values.emailEmpresa,
          nome_empresa: values.nomeEmpresa,
          existing_id: config ? (config as any).id : undefined,
        },
        headers,
      });
      if (error) throw new Error((data as any)?.error ?? error.message);
      if (data && !(data as any).ok) throw new Error((data as any).error ?? "Erro ao salvar");
    },
    onSuccess: () => {
      toast.success("Configuração ZapSign salva");
      form.setValue("token", "");
      queryClient.invalidateQueries({ queryKey: ["zapsign-config"] });
    },
    onError: (err: Error) => toast.error(err.message || "Erro ao salvar"),
  });

  const handleSave = form.handleSubmit((values) => saveMutation.mutate(values));

  const handleTest = async () => {
    const token = form.getValues("token");
    if (!token && !config) { toast.error("Insira o token primeiro"); return; }
    setTesting(true);
    setTestResult(null);
    try {
      const { error } = await supabase.functions.invoke("integration-hub", {
        body: { action: "test_zapsign", token: token || "saved", tenant_id: tenantId },
      });
      setTestResult(error ? "error" : "success");
      toast[error ? "error" : "success"](error ? "❌ Token inválido" : "✅ Conexão OK");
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
            <PenTool className="h-6 w-6" /> Configuração ZapSign
          </h1>
          <p className="text-muted-foreground mt-1">Configure a integração de assinatura eletrônica</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>ZapSign — Assinatura Eletrônica</CardTitle>
            <CardDescription>Envie contratos para assinatura digital com validade jurídica.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {isError && (
              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-4 text-destructive flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span className="text-sm">{(error as Error)?.message || "Erro ao carregar configuração da ZapSign."}</span>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="token">Token da API ZapSign</Label>
              <div className="relative">
                <Input
                  id="token"
                  type={showToken ? "text" : "password"}
                  placeholder={config ? "••••••••••• (token salvo)" : "Cole o token da API"}
                  {...form.register("token")}
                />
                <Button type="button" variant="ghost" size="icon"
                  className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                  onClick={() => setShowToken(!showToken)}
                >
                  {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
              {config && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <CheckCircle className="h-3 w-3 text-green-600" /> Token configurado
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="emailEmpresa">Email do signatário empresa</Label>
              <Input
                id="emailEmpresa"
                type="email"
                placeholder="gestor@empresa.com"
                {...form.register("emailEmpresa")}
                aria-describedby={form.formState.errors.emailEmpresa ? "emailEmpresa-error" : undefined}
              />
              {form.formState.errors.emailEmpresa ? (
                <p id="emailEmpresa-error" className="text-sm text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {form.formState.errors.emailEmpresa.message}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">Email do gestor que assinará os contratos pela empresa</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="nomeEmpresa">Nome da empresa no contrato</Label>
              <Input
                id="nomeEmpresa"
                placeholder="Empresa Cobrança Ltda"
                {...form.register("nomeEmpresa")}
                aria-describedby={form.formState.errors.nomeEmpresa ? "nomeEmpresa-error" : undefined}
              />
              {form.formState.errors.nomeEmpresa && (
                <p id="nomeEmpresa-error" className="text-sm text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {form.formState.errors.nomeEmpresa.message}
                </p>
              )}
            </div>

            <div className="flex gap-3">
              <Button variant="outline" onClick={handleTest} disabled={testing}>
                <TestTube className="h-4 w-4 mr-2" />{testing ? "Testando..." : "Testar conexão"}
              </Button>
              {testResult && (
                <Badge variant={testResult === "success" ? "default" : "destructive"} className="self-center">
                  {testResult === "success" ? "✅ Conexão OK" : "❌ Falha"}
                </Badge>
              )}
            </div>

            <div className="border-t pt-4">
              <Button onClick={handleSave} disabled={saveMutation.isPending}>
                <Save className="h-4 w-4 mr-2" />{saveMutation.isPending ? "Salvando..." : "Salvar Configuração"}
              </Button>
            </div>

            <div className="bg-muted/50 rounded-lg p-4 space-y-2">
              <p className="text-sm font-medium">URL do Webhook para configurar no ZapSign:</p>
              <code className="block bg-background p-2 rounded text-xs font-mono break-all border">
                {`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/zapsign-webhook`}
              </code>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
