import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface DeliveryFailuresPanelProps {
  dateRange: { start: string; end?: string };
}

export function DeliveryFailuresPanel({ dateRange }: DeliveryFailuresPanelProps) {
  const { tenantId } = useAuth();
  const navigate = useNavigate();

  const { data: totalCount, isLoading: loadingCount } = useQuery({
    queryKey: ['delivery-failures-count', tenantId, dateRange.start, dateRange.end],
    queryFn: async () => {
      if (!tenantId) return 0;
      let q = supabase
        .from('communication_logs')
        .select('*', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('status', 'failed')
        .gte('created_at', dateRange.start);
      if (dateRange.end) q = q.lt('created_at', dateRange.end);
      const { count, error } = await q;
      if (error) throw error;
      return count || 0;
    },
    enabled: !!tenantId,
  });

  const { data: failures = [], isLoading, error, refetch } = useQuery({
    queryKey: ['delivery-failures', tenantId, dateRange.start, dateRange.end],
    queryFn: async () => {
      if (!tenantId) return [];
      let q = supabase
        .from('communication_logs')
        .select('id, case_id, debtor_id, phone, error_message, created_at, debtors(name)')
        .eq('tenant_id', tenantId)
        .eq('status', 'failed')
        .gte('created_at', dateRange.start)
        .order('created_at', { ascending: false })
        .limit(50);
      if (dateRange.end) q = q.lt('created_at', dateRange.end);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as any[];
    },
    enabled: !!tenantId,
  });

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) +
      ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };

  const truncate = (s: string | null, max: number) =>
    !s ? '—' : s.length > max ? s.slice(0, max) + '…' : s;

  return (
    <Card>
      <CardHeader className="pb-3 px-5 pt-5">
        <div className="flex items-center justify-between">
          <CardTitle className="text-md font-medium flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            Disparos não entregues
            {!loadingCount && totalCount != null && totalCount > 0 && (
              <Badge variant="destructive" className="text-xs ml-1">{totalCount}</Badge>
            )}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent className="px-5 pb-5">
        {isLoading ? (
          <div className="space-y-2">
            {[1, 2, 3].map(i => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-2 py-6 text-destructive">
            <p className="text-sm">Erro ao carregar falhas</p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              <RefreshCw className="h-3 w-3 mr-1" /> Tentar novamente
            </Button>
          </div>
        ) : failures.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            Nenhuma falha de entrega no período
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Data/Hora</TableHead>
                  <TableHead className="text-xs">Devedor</TableHead>
                  <TableHead className="text-xs hidden sm:table-cell">Telefone</TableHead>
                  <TableHead className="text-xs">Erro</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {failures.map((row: any) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => row.case_id && navigate(`/cases/${row.case_id}`)}
                  >
                    <TableCell className="text-xs whitespace-nowrap">{formatDate(row.created_at)}</TableCell>
                    <TableCell className="text-xs">{row.debtors?.name || '—'}</TableCell>
                    <TableCell className="text-xs hidden sm:table-cell font-mono">{row.phone || '—'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{truncate(row.error_message, 50)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
