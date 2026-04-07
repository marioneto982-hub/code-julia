import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Key, Plus, Copy, Trash2, AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

const PERMISSIONS = [
  { value: "import", label: "Importação de Casos" },
  { value: "read_cases", label: "Leitura de Casos" },
  { value: "read_payments", label: "Leitura de Pagamentos" },
  { value: "webhooks", label: "Webhooks" },
];

export default function ApiKeysPage() {
  const { toast } = useToast();
  const { tenantId } = useAuth();
  const [keys, setKeys] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>(["import"]);

  const fetchKeys = async () => {
    if (!tenantId) {
      setKeys([]);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data, error } = await supabase
        .from("api_keys")
        .select("id, name, key_prefix, permissions, rate_limit_per_hour, total_requests, last_used_at, revoked_at, created_at")
        .eq("company_id", tenantId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setKeys(data ?? []);
    } catch (err: any) {
      setError(err.message || "Erro ao carregar API keys");
      setKeys([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchKeys();
  }, [tenantId]);

  const generateApiKey = async () => {
    if (!newKeyName.trim()) {
      toast({ title: "Erro", description: "Nome da chave é obrigatório", variant: "destructive" });
      return;
    }

    if (!tenantId) {
      toast({ title: "Erro", description: "Tenant não identificado", variant: "destructive" });
      return;
    }

    // Generate a random API key
    const rawKey = `rcm_live_${crypto.randomUUID().replace(/-/g, "")}`;
    const prefix = rawKey.slice(0, 16);

    // Hash the key
    const encoder = new TextEncoder();
    const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(rawKey));
    const keyHash = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");

    const currentUser = await supabase.auth.getUser();
    const createdBy = currentUser.data.user?.id;
    if (!createdBy) {
      toast({ title: "Erro", description: "Usuário não autenticado", variant: "destructive" });
      return;
    }

    const { error } = await supabase.from("api_keys").insert({
      key_hash: keyHash,
      key_prefix: prefix,
      name: newKeyName,
      permissions: selectedPermissions,
      created_by: createdBy,
      company_id: tenantId,
    });

    if (error) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
      return;
    }

    setGeneratedKey(rawKey);
    setNewKeyName("");
    setSelectedPermissions(["import"]);
    void fetchKeys();
    toast({ title: "Chave gerada com sucesso!" });
  };

  const revokeKey = async (id: string) => {
    const currentUser = await supabase.auth.getUser();
    const revokedBy = currentUser.data.user?.id;
    if (!revokedBy) {
      toast({ title: "Erro", description: "Usuário não autenticado", variant: "destructive" });
      return;
    }

    const { error } = await supabase
      .from("api_keys")
      .update({ revoked_at: new Date().toISOString(), revoked_by: revokedBy })
      .eq("id", id);

    if (error) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
      return;
    }

    toast({ title: "Chave revogada com sucesso" });
    void fetchKeys();
  };

  const copyKey = () => {
    if (generatedKey) {
      navigator.clipboard.writeText(generatedKey);
      toast({ title: "Chave copiada!" });
    }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-foreground">API Keys</h1>
            <p className="text-muted-foreground">Gerencie chaves de acesso à API REST do RecuperaCRM</p>
          </div>
          <Dialog open={showCreate} onOpenChange={(o) => { setShowCreate(o); if (!o) { setGeneratedKey(null); setNewKeyName(""); } }}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-2" />Gerar Nova Chave</Button>
            </DialogTrigger>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle>Gerar Nova API Key</DialogTitle>
                <DialogDescription>Crie uma chave para integração via API REST.</DialogDescription>
              </DialogHeader>
              {generatedKey ? (
                <div className="space-y-4">
                  <div className="p-4 bg-destructive/10 border border-destructive/20 rounded-lg">
                    <div className="flex items-center gap-2 mb-2">
                      <AlertTriangle className="h-4 w-4 text-destructive" />
                      <span className="font-semibold text-sm text-destructive">Copie e salve esta chave. Ela não será exibida novamente.</span>
                    </div>
                    <div className="flex items-center gap-2 mt-3">
                      <code className="flex-1 text-xs bg-muted p-2 rounded break-all font-mono">{generatedKey}</code>
                      <Button size="icon" variant="outline" onClick={copyKey}><Copy className="h-4 w-4" /></Button>
                    </div>
                  </div>
                  <Button className="w-full" onClick={() => { setShowCreate(false); setGeneratedKey(null); setNewKeyName(""); }}>Entendido, já copiei</Button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <Label>Nome descritivo</Label>
                    <Input value={newKeyName} onChange={e => setNewKeyName(e.target.value)} placeholder="Ex: Integração ERP Credor X" />
                  </div>
                  <div>
                    <Label>Permissões</Label>
                    <div className="space-y-2 mt-2">
                      {PERMISSIONS.map(p => (
                        <div key={p.value} className="flex items-center gap-2">
                          <Checkbox
                            checked={selectedPermissions.includes(p.value)}
                            onCheckedChange={(c) => {
                              setSelectedPermissions(prev =>
                                c ? [...prev, p.value] : prev.filter(x => x !== p.value)
                              );
                            }}
                          />
                          <span className="text-sm">{p.label}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <Button className="w-full" onClick={generateApiKey}>Gerar Chave</Button>
                </div>
              )}
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Key className="h-5 w-5" />Chaves Ativas</CardTitle>
            <CardDescription>Chaves de API para integração com sistemas externos</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-12 text-muted-foreground">
                <p>Carregando API keys...</p>
              </div>
            ) : error ? (
              <div className="text-center py-12 text-destructive flex flex-col items-center gap-2">
                <AlertTriangle className="h-5 w-5" />
                <p>{error}</p>
                <Button variant="outline" size="sm" onClick={() => void fetchKeys()}>
                  Tentar novamente
                </Button>
              </div>
            ) : keys.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Key className="h-12 w-12 mx-auto mb-4 opacity-30" />
                <p>Nenhuma API key cadastrada</p>
                <p className="text-sm">Gere uma chave para começar a usar a API REST</p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>Prefixo</TableHead>
                    <TableHead>Permissões</TableHead>
                    <TableHead>Rate Limit</TableHead>
                    <TableHead>Uso</TableHead>
                    <TableHead>Último uso</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {keys.map((key) => (
                    <TableRow key={key.id}>
                      <TableCell className="font-medium">{key.name}</TableCell>
                      <TableCell className="font-mono text-xs">{key.key_prefix}...</TableCell>
                      <TableCell className="text-sm">{(key.permissions ?? []).join(", ") || "—"}</TableCell>
                      <TableCell>{key.rate_limit_per_hour ?? 1000}/h</TableCell>
                      <TableCell>{key.total_requests ?? 0}</TableCell>
                      <TableCell>{key.last_used_at ? new Date(key.last_used_at).toLocaleString("pt-BR") : "Nunca"}</TableCell>
                      <TableCell>
                        <span className={key.revoked_at ? "text-muted-foreground" : "text-emerald-600"}>
                          {key.revoked_at ? "Revogada" : "Ativa"}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => void revokeKey(key.id)}
                          disabled={Boolean(key.revoked_at)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Documentação da API</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">Endpoint de importação:</p>
            <code className="block bg-muted p-3 rounded text-xs font-mono">POST /functions/v1/api-import-cases</code>
            <p className="text-sm text-muted-foreground mt-4">Autenticação:</p>
            <code className="block bg-muted p-3 rounded text-xs font-mono">Authorization: Bearer rcm_live_...</code>
            <p className="text-sm text-muted-foreground mt-4">Rate limiting: 1000 requisições/hora por chave</p>
            <Button variant="outline" onClick={() => window.open("/docs/api", "_blank")}>Ver documentação completa</Button>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
