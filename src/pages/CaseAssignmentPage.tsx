import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { UserCheck, Users, Bot } from 'lucide-react';
import { SensitiveData } from '@/components/auth/SensitiveData';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { LoadingState } from '@/components/ui/loading-state';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { toast } from 'sonner';

export default function CaseAssignmentPage() {
  const [selected, setSelected] = useState<string[]>([]);
  const [assignTo, setAssignTo] = useState<string | undefined>();
  const queryClient = useQueryClient();

  const { data: cases, isLoading, error, refetch } = useQuery({
    queryKey: ['cases-for-assignment'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('collection_cases')
        .select(`
          id,
          case_number,
          stage,
          priority,
          assigned_to,
          total_debt,
          debtor:debtors(full_name, document_number)
        `)
        .in('stage', ['novo', 'contato_inicial', 'em_negociacao', 'proposta_enviada'])
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });

  const { data: operators } = useQuery({
    queryKey: ['operators-list'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name')
        .order('full_name');
      if (error) throw error;
      return data;
    },
  });

  const assignMutation = useMutation({
    mutationFn: async ({ caseIds, operatorId }: { caseIds: string[]; operatorId: string }) => {
      const { error } = await supabase
        .from('collection_cases')
        .update({ assigned_to: operatorId })
        .in('id', caseIds);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${selected.length} caso(s) atribuído(s) com sucesso`);
      setSelected([]);
      setAssignTo(undefined);
      queryClient.invalidateQueries({ queryKey: ['cases-for-assignment'] });
    },
    onError: () => {
      toast.error('Erro ao atribuir casos. Tente novamente.');
    },
  });

  const toggleSelect = (id: string) => {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleAssign = () => {
    if (!assignTo || selected.length === 0) return;
    assignMutation.mutate({ caseIds: selected, operatorId: assignTo });
  };

  const formatCurrency = (v: number) =>
    v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Atribuição de Casos</h1>
            <p className="text-sm text-muted-foreground mt-1">Atribua ou reatribua casos a operadores</p>
          </div>
          {selected.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">{selected.length} selecionado(s)</span>
              <Select value={assignTo} onValueChange={setAssignTo}>
                <SelectTrigger className="w-48 h-9">
                  <SelectValue placeholder="Atribuir a..." />
                </SelectTrigger>
                <SelectContent>
                  {operators?.map(op => (
                    <SelectItem key={op.id} value={op.id}>{op.full_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                className="gap-1.5"
                onClick={handleAssign}
                disabled={!assignTo || assignMutation.isPending}
              >
                <UserCheck className="h-4 w-4" />
                {assignMutation.isPending ? 'Atribuindo...' : 'Atribuir'}
              </Button>
            </div>
          )}
        </div>

        {isLoading && <LoadingState rows={8} />}

        {error && (
          <ErrorState
            message="Não foi possível carregar os casos."
            onRetry={() => refetch()}
          />
        )}

        {!isLoading && !error && (!cases || cases.length === 0) && (
          <EmptyState
            title="Nenhum caso para atribuição"
            description="Todos os casos já estão atribuídos ou não há casos nos estágios iniciais."
          />
        )}

        {!isLoading && !error && cases && cases.length > 0 && (
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th className="w-10"></th>
                      <th>Devedor</th>
                      <th>Caso</th>
                      <th>Valor</th>
                      <th>Estágio</th>
                      <th>Responsável Atual</th>
                      <th>Prioridade</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cases.map(c => {
                      const debtor = c.debtor as any;
                      const debtorName = debtor?.full_name ?? '—';
                      const debtorDoc = debtor?.document_number ?? '';
                      const stage = c.stage ?? 'novo';
                      const priority = c.priority ?? 'media';

                      return (
                        <tr key={c.id}>
                          <td>
                            <Checkbox
                              checked={selected.includes(c.id)}
                              onCheckedChange={() => toggleSelect(c.id)}
                            />
                          </td>
                          <td>
                            <div>
                              <p className="font-medium text-sm">{debtorName}</p>
                              {debtorDoc && (
                                <SensitiveData
                                  value={debtorDoc}
                                  type={debtorDoc.length > 14 ? 'cnpj' : 'cpf'}
                                  className="text-xs text-muted-foreground"
                                />
                              )}
                            </div>
                          </td>
                          <td className="text-xs text-muted-foreground font-mono">{c.case_number ?? '—'}</td>
                          <td className="text-sm font-medium">{formatCurrency(c.total_debt ?? 0)}</td>
                          <td>
                            <span className={`status-badge ${
                              stage === 'em_negociacao' ? 'status-pending' :
                              stage === 'acordo' ? 'status-success' :
                              stage === 'juridico' ? 'status-danger' :
                              'status-info'
                            }`}>
                              {stage.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td>
                            <div className="flex items-center gap-1.5">
                              {c.assigned_to ? (
                                <>
                                  <UserCheck className="h-3.5 w-3.5 text-muted-foreground" />
                                  <span className="text-sm">{c.assigned_to}</span>
                                </>
                              ) : (
                                <span className="text-sm text-muted-foreground italic">Não atribuído</span>
                              )}
                            </div>
                          </td>
                          <td>
                            <span className={`status-badge ${
                              priority === 'alta' ? 'status-danger' :
                              priority === 'media' ? 'status-warning' :
                              'status-neutral'
                            }`}>
                              {priority}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
