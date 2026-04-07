import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Key, Plus, Copy, Trash2, AlertTriangle } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertCircle } from "lucide-react";

const PERMISSIONS = [
  { value: "import", label: "Importação de Casos" },
  { value: "read_cases", label: "Leitura de Casos" },
  { value: "read_payments", label: "Leitura de Pagamentos" },
  { value: "webhooks", label: "Webhooks" },
];

export default function ApiKeysPage() {
  const { toast } = useToast();
  const { tenantId, user } = useAuth();
  const [creating, setCreating] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [generatedKey, setGeneratedKey] = useState<string | null>(null);
  const [newKeyName, setNewKeyName] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>(["import"]);

  const keysQuery = useQuery({
    queryKey: ["api-keys", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("api_keys")
        .select("id, name, key_prefix, permissions, created_at, last_used_at, revoked_at")
        .is("revoked_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const generateApiKey = async () => {
    if (!newKeyName.trim()) {
      toast({ title: "Erro", description: "Nome da chave é obrigatório", variant: "destructive" });
      return;
    }
    if (!tenantId || !user?.id) {
      toast({ title: "Erro", description: "Sessão ou escritório não identificado.", variant: "destructive" });
      return;
    }

    setCreating(true);
    try {
      const rawKey = `rcm_live_${crypto.randomUUID().replace(/-/g, "")}`;
      const prefix = rawKey.slice(0, 16);

      const encoder = new TextEncoder();
      const hashBuffer = await crypto.subtle.digest("SHA-256", encoder.encode(rawKey));
      const keyHash = Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, "0")).join("");

      const { error } = await supabase.from("api_keys").insert({
        key_hash: keyHash,
        key_prefix: prefix,
        name: newKeyName,
        permissions: selectedPermissions,
        created_by: user.id,
        company_id: tenantId,
      });

      if (error) {
        toast({ title: "Erro", description: error.message, variant: "destructive" });
        return;
      }

      setGeneratedKey(rawKey);
      toast({ title: "Chave gerada com sucesso!" });
      await keysQuery.refetch();
    } finally {
      setCreating(false);
    }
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
                  <Button className="w-full" onClick={generateApiKey} disabled={creating}>
                    {creating ? "Gerando…" : "Gerar Chave"}
                  </Button>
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
            {keysQuery.isLoading ? (
              <div className="space-y-3 py-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : keysQuery.isError ? (
              <div className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-destructive">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-medium">Erro ao carregar chaves</p>
                  <p className="text-sm">{keysQuery.error instanceof Error ? keysQuery.error.message : "Erro."}</p>
                </div>
              </div>
            ) : (keysQuery.data?.length ?? 0) === 0 ? (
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
                    <TableHead>Criada em</TableHead>
                    <TableHead>Último uso</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {keysQuery.data!.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{row.name}</TableCell>
                      <TableCell><code className="text-xs">{row.key_prefix}…</code></TableCell>
                      <TableCell className="text-sm">{(row.permissions || []).join(", ") || "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {new Date(row.created_at).toLocaleString("pt-BR")}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {row.last_used_at ? new Date(row.last_used_at).toLocaleString("pt-BR") : "—"}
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
