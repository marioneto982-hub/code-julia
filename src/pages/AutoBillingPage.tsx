import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";

type ChargeChannel = "whatsapp" | "sms" | "email";

interface AutoChargeConfig {
  id: string;
  tenant_id: string;
  nome: string;
  canal: ChargeChannel;
  dias_antes_vencimento: number;
  ativo: boolean;
  ultima_execucao: string | null;
  created_at?: string;
}

interface AutoChargeConfigInsert {
  tenant_id: string;
  nome: string;
  canal: ChargeChannel;
  dias_antes_vencimento: number;
  ativo: boolean;
}

interface RuleFormState {
  nome: string;
  canal: ChargeChannel;
  dias_antes_vencimento: string;
  ativo: boolean;
}

const INITIAL_FORM: RuleFormState = {
  nome: "",
  canal: "whatsapp",
  dias_antes_vencimento: "3",
  ativo: true,
};

function formatLastRun(value: string | null) {
  if (!value) return "Nunca executada";
  return new Date(value).toLocaleString("pt-BR", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

async function fetchAutoChargeConfigs(tenantId: string): Promise<AutoChargeConfig[]> {
  const { data, error } = await supabase
    .from("auto_charge_configs" as any)
    .select("id, tenant_id, nome, canal, dias_antes_vencimento, ativo, ultima_execucao, created_at")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as AutoChargeConfig[];
}

export default function AutoBillingPage() {
  const queryClient = useQueryClient();
  const { tenantId } = useAuth();
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<RuleFormState>(INITIAL_FORM);

  const rulesQuery = useQuery({
    queryKey: ["auto-charge-configs", tenantId],
    enabled: !!tenantId,
    queryFn: () => fetchAutoChargeConfigs(tenantId!),
  });

  const createRuleMutation = useMutation({
    mutationFn: async (payload: AutoChargeConfigInsert) => {
      const { error } = await supabase.from("auto_charge_configs" as any).insert(payload);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast({ title: "Regra criada", description: "Nova regra de cobranca automatica salva." });
      setForm(INITIAL_FORM);
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["auto-charge-configs"] });
    },
    onError: (error: Error) => {
      toast({ title: "Erro ao criar regra", description: error.message, variant: "destructive" });
    },
  });

  const toggleRuleMutation = useMutation({
    mutationFn: async (rule: AutoChargeConfig) => {
      const { error } = await supabase
        .from("auto_charge_configs" as any)
        .update({ ativo: !rule.ativo })
        .eq("id", rule.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["auto-charge-configs"] });
    },
    onError: (error: Error) => {
      toast({ title: "Erro ao atualizar regra", description: error.message, variant: "destructive" });
    },
  });

  const deleteRuleMutation = useMutation({
    mutationFn: async (ruleId: string) => {
      const { error } = await supabase
        .from("auto_charge_configs" as any)
        .delete()
        .eq("id", ruleId);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast({ title: "Regra removida", description: "Regra excluida com sucesso." });
      await queryClient.invalidateQueries({ queryKey: ["auto-charge-configs"] });
    },
    onError: (error: Error) => {
      toast({ title: "Erro ao excluir regra", description: error.message, variant: "destructive" });
    },
  });

  const totalRulesLabel = useMemo(() => {
    const total = rulesQuery.data?.length ?? 0;
    return total === 1 ? "1 regra configurada" : `${total} regras configuradas`;
  }, [rulesQuery.data]);

  const handleCreateRule = () => {
    if (!tenantId) {
      toast({ title: "Tenant nao encontrado", variant: "destructive" });
      return;
    }
    if (!form.nome.trim()) {
      toast({ title: "Nome obrigatorio", description: "Informe um nome para a regra.", variant: "destructive" });
      return;
    }
    const dias = Number(form.dias_antes_vencimento);
    if (!Number.isFinite(dias) || dias < 0) {
      toast({ title: "Dias invalidos", description: "Informe um numero valido.", variant: "destructive" });
      return;
    }
    createRuleMutation.mutate({
      tenant_id: tenantId,
      nome: form.nome.trim(),
      canal: form.canal,
      dias_antes_vencimento: dias,
      ativo: form.ativo,
    });
  };

  return (
    <AppLayout>
      <div className="space-y-6 p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Cobranca Automatica</h1>
            <p className="mt-1 text-sm text-muted-foreground">Configure regras automaticas de cobranca.</p>
          </div>
          <Dialog open={dialogOpen} onOpenChange={(o) => { setDialogOpen(o); if (!o && !createRuleMutation.isPending) setForm(INITIAL_FORM); }}>
            <DialogTrigger asChild>
              <Button className="gap-2"><Plus className="h-4 w-4" />Nova Regra</Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader><DialogTitle>Nova Regra</DialogTitle></DialogHeader>
              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <p className="text-sm font-medium">Nome</p>
                  <Input value={form.nome} onChange={(e) => setForm((c) => ({ ...c, nome: e.target.value }))} placeholder="Ex: WhatsApp 3 dias antes" />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium">Canal</p>
                  <Select value={form.canal} onValueChange={(v: ChargeChannel) => setForm((c) => ({ ...c, canal: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="whatsapp">WhatsApp</SelectItem>
                      <SelectItem value="sms">SMS</SelectItem>
                      <SelectItem value="email">Email</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium">Dias antes do vencimento</p>
                  <Input type="number" min={0} value={form.dias_antes_vencimento} onChange={(e) => setForm((c) => ({ ...c, dias_antes_vencimento: e.target.value }))} />
                </div>
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <p className="text-sm font-medium">Ativo</p>
                    <p className="text-xs text-muted-foreground">Regra sera usada nos proximos processamentos.</p>
                  </div>
                  <Switch checked={form.ativo} onCheckedChange={(v) => setForm((c) => ({ ...c, ativo: v }))} />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => { setDialogOpen(false); setForm(INITIAL_FORM); }} disabled={createRuleMutation.isPending}>Cancelar</Button>
                <Button onClick={handleCreateRule} disabled={createRuleMutation.isPending}>{createRuleMutation.isPending ? "Salvando..." : "Salvar regra"}</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Regras de Cobranca</CardTitle>
            <p className="text-sm text-muted-foreground">{totalRulesLabel}</p>
          </CardHeader>
          <CardContent>
            {rulesQuery.isLoading ? (
              <div className="space-y-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
            ) : rulesQuery.isError ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center">
                <p className="text-sm font-medium text-destructive">Erro ao carregar regras</p>
              </div>
            ) : (rulesQuery.data?.length ?? 0) === 0 ? (
              <div className="rounded-lg border border-dashed p-10 text-center">
                <p className="text-sm font-medium">Nenhuma regra configurada</p>
                <p className="mt-1 text-sm text-muted-foreground">Crie a primeira regra para automatizar sua cobranca.</p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>Canal</TableHead>
                    <TableHead>Dias antes</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Ultima execucao</TableHead>
                    <TableHead>Ativo</TableHead>
                    <TableHead className="text-right">Acoes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rulesQuery.data?.map((rule) => (
                    <TableRow key={rule.id}>
                      <TableCell className="font-medium">{rule.nome}</TableCell>
                      <TableCell className="uppercase">{rule.canal}</TableCell>
                      <TableCell>{rule.dias_antes_vencimento}</TableCell>
                      <TableCell><Badge variant={rule.ativo ? "default" : "secondary"}>{rule.ativo ? "Ativa" : "Inativa"}</Badge></TableCell>
                      <TableCell>{formatLastRun(rule.ultima_execucao)}</TableCell>
                      <TableCell><Switch checked={rule.ativo} onCheckedChange={() => toggleRuleMutation.mutate(rule)} disabled={toggleRuleMutation.isPending} /></TableCell>
                      <TableCell className="text-right">
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon"><Trash2 className="h-4 w-4" /></Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Excluir regra?</AlertDialogTitle>
                              <AlertDialogDescription>Remove "{rule.nome}" permanentemente.</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancelar</AlertDialogCancel>
                              <AlertDialogAction onClick={() => deleteRuleMutation.mutate(rule.id)}>Excluir</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
