import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Calculator, AlertTriangle, Save, Info } from "lucide-react";

export default function FinancialConfigPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const tenantId = profile?.tenant_id;

  const { data: config, isLoading, isError, error } = useQuery({
    queryKey: ["interest-fee-config", tenantId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("interest_fee_config")
        .select("*")
        .eq("tenant_id", tenantId!)
        .single();

      if (error && error.code === "PGRST116") {
        // No config yet - return defaults
        return {
          monthly_interest_rate: 0.01,
          late_fee_percent: 0.02,
          interest_calculation_method: "simple",
          calculation_basis: "current_balance",
          max_total_charges_percent: 20,
        };
      }
      if (error) throw error;
      return data;
    },
    enabled: !!tenantId,
  });

  const [form, setForm] = useState<{
    monthly_interest_rate: number;
    late_fee_percent: number;
    interest_calculation_method: string;
    calculation_basis: string;
    max_total_charges_percent: number;
  } | null>(null);

  // Initialize form from config
  const currentForm = form || (config ? {
    monthly_interest_rate: Number(config.monthly_interest_rate) * 100,
    late_fee_percent: Number(config.late_fee_percent) * 100,
    interest_calculation_method: config.interest_calculation_method,
    calculation_basis: config.calculation_basis,
    max_total_charges_percent: Number(config.max_total_charges_percent),
  } : null);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!currentForm) return;

      // Validate legal limits
      if (currentForm.monthly_interest_rate > 1) {
        throw new Error("Juros mensais não podem exceder 1% a.m. (limite CDC)");
      }
      if (currentForm.late_fee_percent > 2) {
        throw new Error("Multa não pode exceder 2% (limite CDC)");
      }

      const payload = {
        tenant_id: tenantId!,
        monthly_interest_rate: currentForm.monthly_interest_rate / 100,
        late_fee_percent: currentForm.late_fee_percent / 100,
        interest_calculation_method: currentForm.interest_calculation_method,
        calculation_basis: currentForm.calculation_basis,
        max_total_charges_percent: currentForm.max_total_charges_percent,
        updated_by: profile?.user_id,
      };

      const { error } = await (supabase as any)
        .from("interest_fee_config")
        .upsert(payload, { onConflict: "tenant_id" });

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Configuração financeira salva com sucesso");
      queryClient.invalidateQueries({ queryKey: ["interest-fee-config"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  return (
    <AppLayout>
      <div className="space-y-6 max-w-2xl">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">Configuração Financeira</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Juros, multa e encargos para boletos vencidos</p>
        </div>

        {/* Legal warning */}
        <Card className="border-l-4 border-l-warning bg-warning/5">
          <CardContent className="p-4 flex gap-3">
            <AlertTriangle className="h-5 w-5 text-warning shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-foreground">Limites legais pelo CDC (Art. 52)</p>
              <p className="text-xs text-muted-foreground mt-1">
                Juros de mora: máximo <strong>1% ao mês</strong>. Multa por atraso: máximo <strong>2%</strong> sobre o valor original.
                Valores acima desses limites são considerados prática abusiva e podem gerar responsabilidade legal.
              </p>
            </div>
          </CardContent>
        </Card>

        {isLoading ? (
          <div className="space-y-4">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
          </div>
        ) : isError ? (
          <Card>
            <CardContent className="py-10 text-center text-destructive flex flex-col items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              <span>{(error as Error)?.message || "Erro ao carregar configuração financeira."}</span>
            </CardContent>
          </Card>
        ) : currentForm ? (
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-md font-medium flex items-center gap-2">
                <Calculator className="h-4 w-4" /> Parâmetros de Cálculo
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="flex items-center gap-1">
                    Taxa de Juros Mensal (%)
                    <Info className="h-3 w-3 text-muted-foreground" />
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={currentForm.monthly_interest_rate}
                    onChange={e => setForm({ ...currentForm, monthly_interest_rate: Number(e.target.value) })}
                    className="font-mono"
                  />
                  <p className="text-xs text-muted-foreground mt-1">Máximo legal: 1.00%</p>
                  {currentForm.monthly_interest_rate > 1 && (
                    <p className="text-xs text-destructive mt-0.5 font-medium">⚠ Acima do limite legal CDC</p>
                  )}
                </div>
                <div>
                  <Label className="flex items-center gap-1">
                    Multa por Atraso (%)
                    <Info className="h-3 w-3 text-muted-foreground" />
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    max="2"
                    value={currentForm.late_fee_percent}
                    onChange={e => setForm({ ...currentForm, late_fee_percent: Number(e.target.value) })}
                    className="font-mono"
                  />
                  <p className="text-xs text-muted-foreground mt-1">Máximo legal: 2.00%</p>
                  {currentForm.late_fee_percent > 2 && (
                    <p className="text-xs text-destructive mt-0.5 font-medium">⚠ Acima do limite legal CDC</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label>Método de Cálculo</Label>
                  <Select
                    value={currentForm.interest_calculation_method}
                    onValueChange={v => setForm({ ...currentForm, interest_calculation_method: v })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="simple">Juros Simples</SelectItem>
                      <SelectItem value="compound">Juros Compostos</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Base de Cálculo</Label>
                  <Select
                    value={currentForm.calculation_basis}
                    onValueChange={v => setForm({ ...currentForm, calculation_basis: v })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="original_value">Valor Original</SelectItem>
                      <SelectItem value="current_balance">Saldo Atual</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label>Limite Máximo Total de Encargos (% do valor original)</Label>
                <Input
                  type="number"
                  step="1"
                  min="1"
                  max="100"
                  value={currentForm.max_total_charges_percent}
                  onChange={e => setForm({ ...currentForm, max_total_charges_percent: Number(e.target.value) })}
                  className="font-mono max-w-xs"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Encargos totais (multa + juros) são limitados a este percentual do valor original
                </p>
              </div>

              {/* Preview calculation */}
              <div className="bg-muted/50 rounded-lg p-4 border border-border">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">
                  Exemplo de cálculo — Boleto de R$ 1.000,00 com 30 dias de atraso
                </p>
                <div className="space-y-1.5 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Valor original:</span>
                    <span className="font-mono">R$ 1.000,00</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Multa ({currentForm.late_fee_percent}%):</span>
                    <span className="font-mono">R$ {(1000 * currentForm.late_fee_percent / 100).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Juros ({currentForm.monthly_interest_rate}% a.m. × 30 dias):</span>
                    <span className="font-mono">R$ {(1000 * currentForm.monthly_interest_rate / 100).toFixed(2)}</span>
                  </div>
                  <div className="border-t border-border pt-1.5 flex justify-between font-medium">
                    <span>Valor total:</span>
                    <span className="font-mono">
                      R$ {(1000 + 1000 * currentForm.late_fee_percent / 100 + 1000 * currentForm.monthly_interest_rate / 100).toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending || currentForm.monthly_interest_rate > 1 || currentForm.late_fee_percent > 2}
                  className="gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" />
                  {saveMutation.isPending ? "Salvando..." : "Salvar Configuração"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AppLayout>
  );
}
