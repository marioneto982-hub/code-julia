import { useState, useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Target, Plus, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

const GOAL_TYPES = [
  { value: "contacts_per_day", label: "Contatos por dia" },
  { value: "proposals_per_week", label: "Propostas por semana" },
  { value: "agreements_per_month", label: "Acordos por mês" },
  { value: "recovery_value_per_month", label: "Valor recuperado por mês" },
  { value: "promises_registered_per_week", label: "Promessas por semana" },
  { value: "cases_processed_per_day", label: "Casos processados por dia" },
  { value: "sla_compliance_percent", label: "Aderência SLA (%)" },
];

export default function GoalsPage() {
  const { profile } = useAuth();
  const [goals, setGoals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState({ goal_type: "", target_value: "", period: "daily", applies_to: "company", valid_from: new Date().toISOString().split("T")[0] });

  useEffect(() => { fetchGoals(); }, []);

  const fetchGoals = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error } = await supabase.from("productivity_goals").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      setGoals(data || []);
    } catch (err: any) {
      setError(err?.message || "Erro ao carregar metas.");
    } finally {
      setLoading(false);
    }
  };

  const createGoal = async () => {
    if (!form.goal_type || !form.target_value) { toast.error("Preencha todos os campos"); return; }
    const { error } = await (supabase as any).from("productivity_goals").insert({
      goal_type: form.goal_type,
      target_value: parseFloat(form.target_value),
      period: form.period,
      applies_to: form.applies_to,
      valid_from: form.valid_from,
      created_by: profile?.user_id || "",
      tenant_id: profile?.tenant_id || "",
    });
    if (error) toast.error("Erro ao criar meta");
    else { toast.success("Meta criada"); setDialogOpen(false); fetchGoals(); }
  };

  const periodLabels: Record<string, string> = { daily: "Diária", weekly: "Semanal", monthly: "Mensal" };
  const appliesToLabels: Record<string, string> = { operator: "Operador", wallet: "Carteira", company: "Empresa" };

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Target className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold text-foreground">Configuração de Metas</h1>
          </div>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button><Plus className="h-4 w-4 mr-1" /> Nova Meta</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Criar Meta</DialogTitle></DialogHeader>
              <div className="space-y-4">
                <div><Label>Tipo de meta</Label>
                  <Select value={form.goal_type} onValueChange={(v) => setForm({ ...form, goal_type: v })}>
                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>{GOAL_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div><Label>Valor alvo</Label><Input type="number" value={form.target_value} onChange={(e) => setForm({ ...form, target_value: e.target.value })} /></div>
                <div><Label>Período</Label>
                  <Select value={form.period} onValueChange={(v) => setForm({ ...form, period: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Diária</SelectItem>
                      <SelectItem value="weekly">Semanal</SelectItem>
                      <SelectItem value="monthly">Mensal</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>Aplica-se a</Label>
                  <Select value={form.applies_to} onValueChange={(v) => setForm({ ...form, applies_to: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="company">Empresa</SelectItem>
                      <SelectItem value="operator">Operador</SelectItem>
                      <SelectItem value="wallet">Carteira</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div><Label>Válido a partir de</Label><Input type="date" value={form.valid_from} onChange={(e) => setForm({ ...form, valid_from: e.target.value })} /></div>
                <Button onClick={createGoal} className="w-full">Criar Meta</Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <Card>
          <CardContent className="pt-4">
            {loading ? <div className="text-center py-8 text-muted-foreground">Carregando...</div> : error ? (
              <div className="text-center py-8 text-destructive flex flex-col items-center gap-2">
                <AlertTriangle className="h-5 w-5" />
                <span>{error}</span>
              </div>
            ) : goals.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">Nenhuma meta cadastrada.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Valor Alvo</TableHead>
                    <TableHead>Período</TableHead>
                    <TableHead>Aplica-se a</TableHead>
                    <TableHead>Válido desde</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {goals.map((g) => (
                    <TableRow key={g.id}>
                      <TableCell>{GOAL_TYPES.find((t) => t.value === g.goal_type)?.label || g.goal_type}</TableCell>
                      <TableCell className="font-medium">{Number(g.target_value).toLocaleString("pt-BR")}</TableCell>
                      <TableCell>{periodLabels[g.period] || g.period}</TableCell>
                      <TableCell>{appliesToLabels[g.applies_to] || g.applies_to}</TableCell>
                      <TableCell>{g.valid_from}</TableCell>
                      <TableCell><Badge variant={g.valid_until && new Date(g.valid_until) < new Date() ? "secondary" : "default"}>{g.valid_until && new Date(g.valid_until) < new Date() ? "Expirada" : "Ativa"}</Badge></TableCell>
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
