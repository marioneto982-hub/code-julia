import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { formatCurrency } from '@/lib/case-pipeline';
import { useAllBoletos, BOLETO_STATUS_CONFIG, CONTEXT_LABELS } from '@/hooks/useBoletos';
import { Calendar, Search } from 'lucide-react';

export default function BoletosPage() {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const { data: boletos = [], isLoading } = useAllBoletos();

  const filtered = boletos.filter(b => {
    if (statusFilter !== 'all' && b.status !== statusFilter) return false;
    if (search) return (b.boleto_number || '').toLowerCase().includes(search.toLowerCase());
    return true;
  });

  const totalEmitted = boletos.filter(b => !['cancelled', 'replaced'].includes(b.status)).reduce((s, b) => s + b.value, 0);
  const totalPaid = boletos.filter(b => ['paid', 'partially_paid'].includes(b.status)).reduce((s, b) => s + (b.paid_value || 0), 0);
  const totalOverdue = boletos.filter(b => b.status === 'overdue').reduce((s, b) => s + b.value, 0);
  const overdueCount = boletos.filter(b => b.status === 'overdue').length;
  const paidOnTime = boletos.filter(b => b.status === 'paid').length;
  const totalPayable = boletos.filter(b => !['cancelled', 'replaced', 'draft'].includes(b.status)).length;
  const onTimeRate = totalPayable > 0 ? Math.round((paidOnTime / totalPayable) * 100) : 0;

  const now = Date.now();
  const upcoming = boletos.filter(b => {
    if (!['issued', 'sent', 'viewed'].includes(b.status)) return false;
    const days = Math.ceil((new Date(b.due_date).getTime() - now) / 86400000);
    return days >= 0 && days <= 7;
  }).sort((a, b) => new Date(a.due_date).getTime() - new Date(b.due_date).getTime());

  return (
    <AppLayout>
      <div className="space-y-6">
        <h1 className="text-2xl font-bold">Boletos</h1>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <Card><CardContent className="pt-4 pb-3">
            <p className="text-[10px] text-muted-foreground uppercase">Total emitido</p>
            <p className="text-xl font-bold">{formatCurrency(totalEmitted)}</p>
          </CardContent></Card>
          <Card><CardContent className="pt-4 pb-3">
            <p className="text-[10px] text-muted-foreground uppercase">Total pago</p>
            <p className="text-xl font-bold text-emerald-600">{formatCurrency(totalPaid)}</p>
          </CardContent></Card>
          <Card><CardContent className="pt-4 pb-3">
            <p className="text-[10px] text-muted-foreground uppercase">Vencido</p>
            <p className="text-xl font-bold text-red-600">{overdueCount} ({formatCurrency(totalOverdue)})</p>
          </CardContent></Card>
          <Card><CardContent className="pt-4 pb-3">
            <p className="text-[10px] text-muted-foreground uppercase">Taxa no prazo</p>
            <p className="text-xl font-bold">{onTimeRate}%</p>
          </CardContent></Card>
          <Card><CardContent className="pt-4 pb-3">
            <p className="text-[10px] text-muted-foreground uppercase">Vencendo 7d</p>
            <p className="text-xl font-bold text-amber-600">{upcoming.length}</p>
          </CardContent></Card>
        </div>

        {upcoming.length > 0 && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2"><Calendar className="h-4 w-4" /> Vencimentos próximos (7 dias)</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-1">
                {upcoming.slice(0, 5).map(b => (
                  <div key={b.id} className="flex items-center justify-between p-2 rounded border text-sm">
                    <div><span className="font-mono text-xs">{b.boleto_number}</span><span className="ml-2">{formatCurrency(b.value)}</span></div>
                    <span className="text-xs text-muted-foreground">{new Date(b.due_date).toLocaleDateString('pt-BR')}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        <div className="flex gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Buscar por número..." value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              {Object.entries(BOLETO_STATUS_CONFIG).map(([k, v]) => (
                <SelectItem key={k} value={k}>{v.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
        ) : (
          <Card>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Número</TableHead>
                  <TableHead>Contexto</TableHead>
                  <TableHead>Valor</TableHead>
                  <TableHead>Vencimento</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Atraso</TableHead>
                  <TableHead>Pago em</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="text-center py-8 text-muted-foreground">Nenhum boleto encontrado</TableCell></TableRow>
                ) : filtered.map(b => {
                  const cfg = BOLETO_STATUS_CONFIG[b.status] || { label: b.status, color: '' };
                  return (
                    <TableRow key={b.id}>
                      <TableCell className="font-mono text-xs">{b.boleto_number}</TableCell>
                      <TableCell className="text-xs">{CONTEXT_LABELS[b.context_type] || b.context_type}</TableCell>
                      <TableCell className="font-semibold">{formatCurrency(b.value)}</TableCell>
                      <TableCell className="text-xs">{new Date(b.due_date).toLocaleDateString('pt-BR')}</TableCell>
                      <TableCell><Badge className={`text-[10px] ${cfg.color}`}>{cfg.label}</Badge></TableCell>
                      <TableCell className="text-xs">{b.status === 'overdue' && b.overdue_days ? <span className="text-red-600 font-medium">{b.overdue_days}d</span> : '—'}</TableCell>
                      <TableCell className="text-xs">{b.paid_at ? new Date(b.paid_at).toLocaleDateString('pt-BR') : '—'}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
