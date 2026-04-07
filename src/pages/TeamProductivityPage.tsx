import { useState, useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Users, Target, TrendingUp, BarChart3, AlertTriangle } from "lucide-react";

export default function TeamProductivityPage() {
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [goals, setGoals] = useState<any[]>([]);
  const [period, setPeriod] = useState("daily");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { fetchData(); }, [period]);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const today = new Date().toISOString().split("T")[0];
      const { data: snaps, error: snapsError } = await supabase
        .from("productivity_snapshots")
        .select("*")
        .eq("snapshot_date", today)
        .order("value_recovered", { ascending: false });
      if (snapsError) throw snapsError;
      setSnapshots(snaps || []);

      const { data: g, error: goalsError } = await supabase
        .from("productivity_goals")
        .select("*")
        .lte("valid_from", today)
        .or(`valid_until.is.null,valid_until.gte.${today}`);
      if (goalsError) throw goalsError;
      setGoals(g || []);
    } catch (err: any) {
      setError(err?.message || "Erro ao carregar produtividade da equipe.");
    } finally {
      setLoading(false);
    }
  };

  const getGoalTarget = (goalType: string) => {
    const goal = goals.find((g) => g.goal_type === goalType && g.applies_to === "company");
    return goal?.target_value || 0;
  };

  const getProgressColor = (pct: number) => pct >= 80 ? "text-green-600" : pct >= 50 ? "text-yellow-600" : "text-destructive";

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Users className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold text-foreground">Produtividade da Equipe</h1>
          </div>
          <Select value={period} onValueChange={setPeriod}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="daily">Hoje</SelectItem>
              <SelectItem value="weekly">Semana</SelectItem>
              <SelectItem value="monthly">Mês</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {[
            { label: "Contatos Realizados", value: snapshots.reduce((s, sn) => s + sn.contacts_made, 0), icon: Target },
            { label: "Propostas Enviadas", value: snapshots.reduce((s, sn) => s + sn.proposals_sent, 0), icon: TrendingUp },
            { label: "Acordos Fechados", value: snapshots.reduce((s, sn) => s + sn.agreements_closed, 0), icon: BarChart3 },
            { label: "Valor Recuperado", value: `R$ ${snapshots.reduce((s, sn) => s + Number(sn.value_recovered), 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, icon: TrendingUp },
          ].map((m, i) => (
            <Card key={i}>
              <CardContent className="pt-4">
                <div className="flex items-center gap-2 mb-1">
                  <m.icon className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">{m.label}</span>
                </div>
                <span className="text-2xl font-bold text-foreground">{m.value}</span>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader><CardTitle className="text-base">Ranking de Operadores</CardTitle></CardHeader>
          <CardContent>
            {loading ? (
              <div className="text-center py-8 text-muted-foreground">Carregando...</div>
            ) : error ? (
              <div className="text-center py-8 text-destructive flex flex-col items-center gap-2">
                <AlertTriangle className="h-5 w-5" />
                <span>{error}</span>
              </div>
            ) : snapshots.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">Nenhum dado de produtividade encontrado para o período.</div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>Operador</TableHead>
                    <TableHead className="text-center">Contatos</TableHead>
                    <TableHead className="text-center">Propostas</TableHead>
                    <TableHead className="text-center">Acordos</TableHead>
                    <TableHead className="text-center">Promessas</TableHead>
                    <TableHead className="text-right">Valor Recuperado</TableHead>
                    <TableHead className="text-center">Meta</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {snapshots.map((s, idx) => {
                    const contactTarget = getGoalTarget("contacts_per_day") || 8;
                    const pct = Math.min(100, Math.round((s.contacts_made / contactTarget) * 100));
                    return (
                      <TableRow key={s.id}>
                        <TableCell className="font-medium">{idx + 1}</TableCell>
                        <TableCell>{s.operator_id?.substring(0, 8) || "—"}</TableCell>
                        <TableCell className="text-center">{s.contacts_made}</TableCell>
                        <TableCell className="text-center">{s.proposals_sent}</TableCell>
                        <TableCell className="text-center">{s.agreements_closed}</TableCell>
                        <TableCell className="text-center">{s.promises_registered}</TableCell>
                        <TableCell className="text-right">R$ {Number(s.value_recovered).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                        <TableCell className="text-center">
                          <div className="flex items-center gap-2">
                            <Progress value={pct} className="h-2 w-16" />
                            <span className={`text-xs font-medium ${getProgressColor(pct)}`}>{pct}%</span>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
