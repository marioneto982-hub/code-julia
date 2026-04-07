import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { CheckCircle, Eye, EyeOff, TestTube, Save, PenTool } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

export default function ZapSignSettingsPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const tenantId = profile?.tenant_id;

  const [token, setToken] = useState("");
  const [emailEmpresa, setEmailEmpresa] = useState("");
  const [nomeEmpresa, setNomeEmpresa] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<"success" | "error" | null>(null);

  const { data: config } = useQuery({
    queryKey: ["zapsign-config", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await supabase
        .from("tenant_zapsign_config" as any)
        .select("*")
        .eq("tenant_id", tenantId)
        .eq("ativo", true)
        .maybeSingle();
      if (data) {
        setEmailEmpresa((data as any).email_empresa || "");
        setNomeEmpresa((data as any).nome_empresa || "");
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
        email_empresa: emailEmpresa,
        nome_empresa: nomeEmpresa,
        ativo: true,
        atualizado_em: new Date().toISOString(),
      };
      if (token) {
        const { data: encrypted } = await supabase.rpc("encrypt_api_key" as any, { plain_key: token });
        payload.token_encrypted = encrypted;
      }
      if (config) {
        await supabase.from("tenant_zapsign_config" as any).update(payload).eq("id", (config as any).id);
      } else {
        payload.criado_em = new Date().toISOString();
        await supabase.from("tenant_zapsign_config" as any).insert(payload);
      }
    },
    onSuccess: () => {
      toast.success("Configuração ZapSign salva");
      setToken("");
      queryClient.invalidateQueries({ queryKey: ["zapsign-config"] });
    },
    onError: () => toast.error("Erro ao salvar"),
  });

  const handleTest = async () => {
    if (!token && !config) { toast.error("Insira o token primeiro"); return; }
    setTesting(true);
    setTestResult(null);
    try {
      const testToken = token || "saved";
      const { error } = await supabase.functions.invoke("integration-hub", {
        body: { action: "test_zapsign", token: testToken, tenant_id: tenantId },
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
            <div className="space-y-2">
              <Label>Token da API ZapSign</Label>
              <div className="relative">
                <Input
                  type={showToken ? "text" : "password"}
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder={config ? "••••••••••• (token salvo)" : "Cole o token da API"}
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
              <Label>Email do signatário empresa</Label>
              <Input value={emailEmpresa} onChange={(e) => setEmailEmpresa(e.target.value)} placeholder="gestor@empresa.com" type="email" />
              <p className="text-xs text-muted-foreground">Email do gestor que assinará os contratos pela empresa</p>
            </div>

            <div className="space-y-2">
              <Label>Nome da empresa no contrato</Label>
              <Input value={nomeEmpresa} onChange={(e) => setNomeEmpresa(e.target.value)} placeholder="Empresa Cobrança Ltda" />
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
              <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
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
