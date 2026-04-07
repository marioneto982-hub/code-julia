import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { UserX, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

interface IdentityMismatchPanelProps {
  dateRange: { start: string; end?: string };
}

export function IdentityMismatchPanel({ dateRange }: IdentityMismatchPanelProps) {
  const { tenantId } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const { data: pendingCount } = useQuery({
    queryKey: ['identity-mismatches-count', tenantId, dateRange.start, dateRange.end],
    queryFn: async () => {
      if (!tenantId) return 0;
      let q = supabase
        .from('conversation_errors' as any)
        .select('*', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('tipo_erro', 'identity_mismatch')
        .eq('requer_humano', true)
        .eq('visualizado', false)
        .gte('created_at', dateRange.start);
      if (dateRange.end) q = q.lt('created_at', dateRange.end);
      const { count, error } = await q;
      if (error) throw error;
      return count || 0;
    },
    enabled: !!tenantId,
  });

  const { data: items = [], isLoading, error, refetch } = useQuery({
    queryKey: ['identity-mismatches', tenantId, dateRange.start, dateRange.end],
    queryFn: async () => {
      if (!tenantId) return [];
      let q = supabase
        .from('conversation_errors' as any)
        .select('id, caso_id, devedor_id, devedor_nome, mensagem_original, requer_humano, visualizado, created_at')
        .eq('tenant_id', tenantId)
        .eq('tipo_erro', 'identity_mismatch')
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

  const markReviewed = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('conversation_errors' as any)
        .update({ visualizado: true })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['identity-mismatches'] });
      qc.invalidateQueries({ queryKey: ['identity-mismatches-count'] });
      qc.invalidateQueries({ queryKey: ['conversation-errors-unread'] });
      toast.success('Marcado como revisado');
    },
  });

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) +
      ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  };

  const truncate = (s: string | null, max: number) =>
    !s ? '—' : s.length > max ? s.slice(0, max) + '…' : s;

  const isPending = (row: any) => row.requer_humano && !row.visualizado;

  return (
    <Card>
      <CardHeader className="pb-3 px-5 pt-5">
        <div className="flex items-center justify-between">
          <CardTitle className="text-md font-medium flex items-center gap-2">
            <UserX className="h-4 w-4" />
            Contatos com divergência
            {pendingCount != null && pendingCount > 0 && (
              <Badge className="text-xs ml-1 bg-[hsl(var(--color-warning-500))] text-white">{pendingCount}</Badge>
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
            <p className="text-sm">Erro ao carregar divergências</p>
            <Button size="sm" variant="outline" onClick={() => refetch()}>
              <RefreshCw className="h-3 w-3 mr-1" /> Tentar novamente
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">
            Nenhuma divergência de identidade no período
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="text-xs">Data/Hora</TableHead>
                  <TableHead className="text-xs">Devedor</TableHead>
                  <TableHead className="text-xs hidden sm:table-cell">Mensagem</TableHead>
                  <TableHead className="text-xs">Status</TableHead>
                  <TableHead className="text-xs text-right">Ação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((row: any) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer hover:bg-muted/50"
                    onClick={() => row.caso_id && navigate(`/cases/${row.caso_id}`)}
                  >
                    <TableCell className="text-xs whitespace-nowrap">{formatDate(row.created_at)}</TableCell>
                    <TableCell className="text-xs">{row.devedor_nome || '—'}</TableCell>
                    <TableCell className="text-xs text-muted-foreground hidden sm:table-cell">
                      {truncate(row.mensagem_original, 60)}
                    </TableCell>
                    <TableCell>
                      {isPending(row) ? (
                        <Badge variant="destructive" className="text-[10px]">Pendente</Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">Revisado</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right" onClick={e => e.stopPropagation()}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        disabled={!isPending(row) || markReviewed.isPending}
                        onClick={() => markReviewed.mutate(row.id)}
                      >
                        Revisar
                      </Button>
                    </TableCell>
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
