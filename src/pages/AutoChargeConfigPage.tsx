import { useState, useEffect } from "react";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Zap, Save, AlertTriangle, CheckCircle, Clock, QrCode, RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

// ─── Schema ──────────────────────────────────────────────────────────────────

const schema = z.object({
  dias_atraso_min: z.coerce
    .number({ invalid_type_error: "Informe um número" })
    .int("Deve ser número inteiro")
    .min(1, "Mínimo: 1 dia")
    .max(365, "Máximo: 365 dias"),
});
type FormValues = z.infer<typeof schema>;

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AutoChargeConfigPage() {
  const { tenantId } = useAuth();
  const queryClient = useQueryClient();
  const [ativo, setAtivo] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { dias_atraso_min: 5 },
  });

  // ── Load existing config ──────────────────────────────────────────────────
  const { data: config, isLoading: configLoading, isError: configError } = useQuery({
    queryKey: ["auto-charge-config", tenantId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("tenant_auto_charge_config")
        .select("*")
        .eq("tenant_id", tenantId!)
        .maybeSingle();
      if (error) throw error;
      return data as { id: string; ativo: boolean; dias_atraso_min: number } | null;
    },
    enabled: !!tenantId,
  });

  // Sync loaded config into form state
  useEffect(() => {
    if (config) {
      setAtivo(config.ativo);
      form.setValue("dias_atraso_min", config.dias_atraso_min);
    }
  }, [config, form]);

  // ── Last run info from audit_logs ─────────────────────────────────────────
  const { data: lastRun } = useQuery({
    queryKey: ["auto-charge-last-run", tenantId],
    queryFn: async () => {
      const { data } = await supabase
        .from("audit_logs")
        .select("created_at, action_description")
        .eq("action", "cron.overdue_auto_charge")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data as { created_at: string; action_description: string } | null;
    },
    enabled: !!tenantId,
    refetchInterval: 60_000,
  });

  // ── PIX gerados ontem ─────────────────────────────────────────────────────
  const { data: pixOntem = 0 } = useQuery<number>({
    queryKey: ["auto-charge-pix-ontem", tenantId],
    queryFn: async () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      yesterday.setHours(0, 0, 0, 0);
      const { count } = await supabase
        .from("asaas_payments")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!)
        .eq("tipo", "avista")
        .gte("criado_em", yesterday.toISOString());
      return count ?? 0;
    },
    enabled: !!tenantId,
  });

  // ── Save mutation ─────────────────────────────────────────────────────────
  const saveMutation = useMutation({
    mutationFn: async (values: FormValues) => {
      if (!tenantId) throw new Error("Tenant não encontrado");
      const payload = {
        tenant_id: tenantId,
        ativo,
        dias_atraso_min: values.dias_atraso_min,
        atualizado_em: new Date().toISOString(),
      };
      if (config) {
        const { error } = await (supabase as any)
          .from("tenant_auto_charge_config")
          .update(payload)
          .eq("id", config.id);
        if (error) throw error;
      } else {
        const { error } = await (supabase as any)
          .from("tenant_auto_charge_config")
          .insert({ ...payload, criado_em: new Date().toISOString() });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Configuração salva com sucesso");
      queryClient.invalidateQueries({ queryKey: ["auto-charge-config"] });
    },
    onError: (err: Error) => toast.error(err.message || "Erro ao salvar"),
  });

  const handleSave = form.handleSubmit((values) => saveMutation.mutate(values));

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <AppLayout>
      <div className="space-y-6 max-w-2xl">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Zap className="h-6 w-6 text-yellow-500" />
            Cobrança Automática
          </h1>
          <p className="text-muted-foreground mt-1">
            Gera PIX automaticamente para devedores sem pagamento pendente, todos os dias úteis às 09:00 BRT.
          </p>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-2 gap-4">
          <Card>
            <CardContent className="pt-5 pb-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-blue-100 flex items-center justify-center">
                  <QrCode className="h-5 w-5 text-blue-700" />
                </div>
                <div>
                  <p className="text-2xl font-bold text-blue-700">{pixOntem}</p>
                  <p className="text-xs text-muted-foreground">PIX gerados ontem</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-5 pb-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center">
                  <Clock className="h-5 w-5 text-muted-foreground" />
                </div>
                <div>
                  {lastRun ? (
                    <>
                      <p className="text-sm font-semibold text-foreground">
                        {formatDistanceToNow(new Date(lastRun.created_at), { addSuffix: true, locale: ptBR })}
                      </p>
                      <p className="text-xs text-muted-foreground">Última execução</p>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-semibold text-muted-foreground">Nunca executado</p>
                      <p className="text-xs text-muted-foreground">Última execução</p>
                    </>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Last run detail */}
        {lastRun?.action_description && (
          <div className="rounded-lg border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Último resultado: </span>
            {lastRun.action_description}
          </div>
        )}

        {/* Config card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Configuração</CardTitle>
            <CardDescription>
              Defina quando e como a cobrança automática deve ser disparada para este tenant.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {configLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : configError ? (
              <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-4 text-destructive flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span className="text-sm">Erro ao carregar configuração.</span>
              </div>
            ) : (
              <>
                {/* Toggle */}
                <div className="flex items-center justify-between rounded-lg border p-4">
                  <div>
                    <p className="font-medium">Cobrança automática</p>
                    <p className="text-sm text-muted-foreground">
                      {ativo
                        ? "Ativa — PIX serão gerados automaticamente todo dia útil"
                        : "Inativa — nenhum PIX será gerado automaticamente"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={ativo ? "default" : "secondary"} className="text-xs">
                      {ativo ? (
                        <><CheckCircle className="h-3 w-3 mr-1" /> Ativa</>
                      ) : "Inativa"}
                    </Badge>
                    <Switch
                      checked={ativo}
                      onCheckedChange={setAtivo}
                    />
                  </div>
                </div>

                {/* Dias atraso */}
                <div className="space-y-2">
                  <Label htmlFor="dias">Dias mínimos de atraso para cobrar</Label>
                  <div className="flex items-center gap-3">
                    <Input
                      id="dias"
                      type="number"
                      min={1}
                      max={365}
                      className="w-32"
                      {...form.register("dias_atraso_min")}
                    />
                    <span className="text-sm text-muted-foreground">dias</span>
                  </div>
                  {form.formState.errors.dias_atraso_min && (
                    <p className="text-sm text-destructive flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" />
                      {form.formState.errors.dias_atraso_min.message}
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Casos sem contato há pelo menos este número de dias receberão um PIX automático
                    (somente se não houver pagamento pendente já gerado).
                  </p>
                </div>

                {/* Save */}
                <div className="border-t pt-4 flex items-center gap-3">
                  <Button onClick={handleSave} disabled={saveMutation.isPending} className="gap-2">
                    {saveMutation.isPending
                      ? <><RefreshCw className="h-4 w-4 animate-spin" /> Salvando…</>
                      : <><Save className="h-4 w-4" /> Salvar configuração</>}
                  </Button>
                  {saveMutation.isSuccess && (
                    <span className="text-sm text-green-600 flex items-center gap-1">
                      <CheckCircle className="h-4 w-4" /> Salvo
                    </span>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Info box */}
        <Card className="border-blue-200 bg-blue-50/50">
          <CardContent className="pt-5 pb-4 text-sm text-blue-800 space-y-1">
            <p className="font-medium">Como funciona</p>
            <ul className="list-disc ml-4 space-y-1 text-blue-700">
              <li>Executa de Seg a Sex às <strong>09:00 BRT</strong></li>
              <li>Busca casos com <code>total_debt &gt; 0</code> sem pagamento pendente</li>
              <li>Só cobra devedores sem contato há pelo menos <strong>N dias</strong></li>
              <li>Cria um PIX via Asaas com vencimento no dia seguinte</li>
              <li>Registra tudo em Auditoria → <em>cron.overdue_auto_charge</em></li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
