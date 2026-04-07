import { useState, useMemo } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Clock, AlertTriangle, CheckCircle, DollarSign, Search } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { formatCurrency } from '@/lib/case-pipeline';

function q(table: string) { return (supabase as any).from(table); }

function maskCpf(cpf: string | null): string {
  if (!cpf) return 'N/A';
  const d = cpf.replace(/\D/g, '');
  if (d.length < 11) return cpf;
  return `${d.slice(0, 3)}.XXX.XXX-${d.slice(9, 11)}`;
}

function daysDiff(dateStr: string): number {
  const target = new Date(dateStr + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / 86400000);
}

function getStatusInfo(status: string, days: number) {
  if (status === 'fulfilled') return { label: 'Cumprida', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
  if (status === 'broken') return { label: 'Quebrada', color: 'bg-red-100 text-red-800 border-red-200' };
  if (status === 'cancelled') return { label: 'Cancelada', color: 'bg-muted text-muted-foreground border-border' };
  // active
  if (days < 0) return { label: 'Vencida', color: 'bg-red-100 text-red-800 border-red-200' };
  if (days <= 2) return { label: 'Vence em breve', color: 'bg-amber-100 text-amber-800 border-amber-200' };
  return { label: 'No prazo', color: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
}

export default function PromisesFullPage() {
  const { tenantId } = useAuth();
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const { data: promises = [], isLoading, isError, error } = useQuery({
    queryKey: ['all-promises', tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await q('case_promises')
        .select('*, collection_cases(id, stage, total_debt, debtors(name, document_number))')
        .eq('tenant_id', tenantId)
        .order('promised_date', { ascending: true })
        .limit(500);
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const filtered = useMemo(() => {
    let list = promises;
    if (statusFilter === 'active') list = list.filter((p: any) => p.status === 'active');
    else if (statusFilter === 'fulfilled') list = list.filter((p: any) => p.status === 'fulfilled');
    else if (statusFilter === 'broken') list = list.filter((p: any) => p.status === 'broken');
    else if (statusFilter === 'overdue') list = list.filter((p: any) => p.status === 'active' && daysDiff(p.promised_date) < 0);
    if (search) {
      const s = search.toLowerCase();
      list = list.filter((p: any) => {
        const name = p.collection_cases?.debtors?.name?.toLowerCase() || '';
        const cpf = p.collection_cases?.debtors?.document_number || '';
        return name.includes(s) || cpf.includes(s);
      });
    }
    return list;
  }, [promises, statusFilter, search]);

  const activePromises = promises.filter((p: any) => p.status === 'active');
  const totalActiveValue = activePromises.reduce((s: number, p: any) => s + (p.promised_value || 0), 0);
  const dueTodayCount = activePromises.filter((p: any) => daysDiff(p.promised_date) === 0).length;
  const overdueCount = activePromises.filter((p: any) => daysDiff(p.promised_date) < 0).length;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Promessas de Pagamento</h1>
          <p className="text-sm text-muted-foreground mt-1">Acompanhamento de todas as promessas registradas pela Julia e operadores</p>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 rounded-md bg-primary/10"><Clock className="h-5 w-5 text-primary" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Promessas Ativas</p>
                <p className="text-xl font-bold">{activePromises.length}</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 rounded-md bg-emerald-500/10"><DollarSign className="h-5 w-5 text-emerald-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Valor Total Prometido</p>
                <p className="text-xl font-bold">{formatCurrency(totalActiveValue)}</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 rounded-md bg-amber-500/10"><AlertTriangle className="h-5 w-5 text-amber-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Vencendo Hoje</p>
                <p className="text-xl font-bold">{dueTodayCount}</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-center gap-3">
              <div className="p-2 rounded-md bg-red-500/10"><AlertTriangle className="h-5 w-5 text-red-600" /></div>
              <div>
                <p className="text-xs text-muted-foreground">Vencidas sem Pagamento</p>
                <p className="text-xl font-bold text-red-600">{overdueCount}</p>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por nome ou CPF..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[180px]"><SelectValue placeholder="Filtrar status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="active">Ativas</SelectItem>
              <SelectItem value="overdue">Vencidas</SelectItem>
              <SelectItem value="fulfilled">Cumpridas</SelectItem>
              <SelectItem value="broken">Quebradas</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Table */}
        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Carregando promessas...</div>
            ) : isError ? (
              <div className="p-8 text-center text-sm text-destructive flex flex-col items-center gap-2">
                <AlertTriangle className="h-5 w-5" />
                <span>{(error as Error)?.message || "Erro ao carregar promessas."}</span>
              </div>
            ) : filtered.length === 0 ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Nenhuma promessa encontrada</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="text-left p-3 font-medium">Devedor</th>
                      <th className="text-left p-3 font-medium">CPF</th>
                      <th className="text-right p-3 font-medium">Valor Prometido</th>
                      <th className="text-left p-3 font-medium">Tipo</th>
                      <th className="text-left p-3 font-medium">Data Prometida</th>
                      <th className="text-center p-3 font-medium">Dias</th>
                      <th className="text-center p-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((p: any) => {
                      const days = daysDiff(p.promised_date);
                      const statusInfo = getStatusInfo(p.status, days);
                      const debtorName = p.collection_cases?.debtors?.name || 'N/A';
                      const cpf = maskCpf(p.collection_cases?.debtors?.document_number);
                      const isEntry = p.notes?.includes('entrada') || p.source === 'installment_entry';

                      return (
                        <tr key={p.id} className="border-b hover:bg-muted/30 transition-colors">
                          <td className="p-3 font-medium">{debtorName}</td>
                          <td className="p-3 text-muted-foreground font-mono text-xs">{cpf}</td>
                          <td className="p-3 text-right font-semibold">{formatCurrency(p.promised_value)}</td>
                          <td className="p-3">
                            <Badge variant="outline" className="text-xs">{isEntry ? 'Entrada' : 'À vista'}</Badge>
                          </td>
                          <td className="p-3">{new Date(p.promised_date).toLocaleDateString('pt-BR')}</td>
                          <td className="p-3 text-center">
                            {p.status === 'active' ? (
                              <span className={`font-semibold text-xs ${days < 0 ? 'text-red-600' : days <= 2 ? 'text-amber-600' : 'text-emerald-600'}`}>
                                {days === 0 ? 'Hoje' : days > 0 ? `${days}d` : `${Math.abs(days)}d atraso`}
                              </span>
                            ) : '—'}
                          </td>
                          <td className="p-3 text-center">
                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium border ${statusInfo.color}`}>
                              {statusInfo.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
