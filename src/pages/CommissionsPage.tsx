import { useState, useEffect } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DollarSign, TrendingUp, FileText, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

export default function CommissionsPage() {
  const [calculations, setCalculations] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("calculations");

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [{ data: calcs, error: calcsError }, { data: reps, error: repsError }] = await Promise.all([
        supabase.from("commission_calculations").select("*").order("calculated_at", { ascending: false }).limit(100),
        supabase.from("commission_reports").select("*").order("created_at", { ascending: false }).limit(50),
      ]);

      if (calcsError) throw calcsError;
      if (repsError) throw repsError;

      setCalculations(calcs || []);
      setReports(reps || []);
    } catch (err: any) {
      setError(err?.message || "Erro ao carregar dados de comissionamento.");
    } finally {
      setLoading(false);
    }
  };

  const totalRecovered = calculations.reduce((s, c) => s + Number(c.recovered_value), 0);
  const totalCommission = calculations.reduce((s, c) => s + Number(c.commission_value), 0);
  const totalRepasse = calculations.reduce((s, c) => s + Number(c.creditor_repasse), 0);

  const statusColors: Record<string, string> = {
    pending: "bg-yellow-100 text-yellow-800",
    included_in_report: "bg-blue-100 text-blue-800",
    paid: "bg-green-100 text-green-800",
    draft: "bg-muted text-muted-foreground",
    approved: "bg-primary/20 text-primary",
  };

  return (
    <AppLayout>
      <div className="p-6 space-y-6">
        <div className="flex items-center gap-3">
          <DollarSign className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold text-foreground">Comissionamento e Repasse</h1>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card><CardContent className="pt-4"><div className="text-sm text-muted-foreground">Total Recuperado</div><div className="text-2xl font-bold text-foreground">R$ {totalRecovered.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></CardContent></Card>
          <Card><CardContent className="pt-4"><div className="text-sm text-muted-foreground">Comissão Agência</div><div className="text-2xl font-bold text-primary">R$ {totalCommission.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></CardContent></Card>
          <Card><CardContent className="pt-4"><div className="text-sm text-muted-foreground">Repasse ao Credor</div><div className="text-2xl font-bold text-foreground">R$ {totalRepasse.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div></CardContent></Card>
        </div>

        <Select value={tab} onValueChange={setTab}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="calculations">Cálculos de Comissão</SelectItem>
            <SelectItem value="reports">Relatórios de Repasse</SelectItem>
          </SelectContent>
        </Select>

        {loading ? <div className="text-center py-8 text-muted-foreground">Carregando...</div> : error ? (
          <Card>
            <CardContent className="py-8 text-center text-destructive flex flex-col items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              <span>{error}</span>
            </CardContent>
          </Card>
        ) : tab === "calculations" ? (
          <Card><CardContent className="pt-4">
            {calculations.length === 0 ? <div className="text-center py-8 text-muted-foreground">Nenhum cálculo de comissão registrado.</div> : (
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Evento</TableHead>
                  <TableHead className="text-right">Valor Recuperado</TableHead>
                  <TableHead className="text-center">% Comissão</TableHead>
                  <TableHead className="text-right">Comissão</TableHead>
                  <TableHead className="text-right">Repasse</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Data</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {calculations.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="capitalize">{c.recovered_event_type?.replace(/_/g, " ")}</TableCell>
                      <TableCell className="text-right">R$ {Number(c.recovered_value).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                      <TableCell className="text-center">{Number(c.commission_percent).toFixed(1)}%</TableCell>
                      <TableCell className="text-right font-medium">R$ {Number(c.commission_value).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                      <TableCell className="text-right">R$ {Number(c.creditor_repasse).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                      <TableCell><Badge className={statusColors[c.status] || ""}>{c.status}</Badge></TableCell>
                      <TableCell className="text-sm text-muted-foreground">{new Date(c.calculated_at).toLocaleDateString("pt-BR")}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent></Card>
        ) : (
          <Card><CardContent className="pt-4">
            {reports.length === 0 ? <div className="text-center py-8 text-muted-foreground">Nenhum relatório gerado.</div> : (
              <Table>
                <TableHeader><TableRow>
                  <TableHead>Período</TableHead>
                  <TableHead className="text-right">Total Recuperado</TableHead>
                  <TableHead className="text-right">Comissão</TableHead>
                  <TableHead className="text-right">Repasse</TableHead>
                  <TableHead className="text-center">Casos</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {reports.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>{r.period_start} a {r.period_end}</TableCell>
                      <TableCell className="text-right">R$ {Number(r.total_recovered).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                      <TableCell className="text-right">R$ {Number(r.total_commission).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                      <TableCell className="text-right">R$ {Number(r.total_repasse).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</TableCell>
                      <TableCell className="text-center">{r.cases_count}</TableCell>
                      <TableCell><Badge className={statusColors[r.status] || ""}>{r.status}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent></Card>
        )}
      </div>
    </AppLayout>
  );
}
