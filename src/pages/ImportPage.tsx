import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Plus, FileSpreadsheet, Loader2, AlertTriangle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';

const STATUS_CONFIG: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  pending: { label: 'Pendente', variant: 'outline' },
  processing: { label: 'Processando', variant: 'secondary' },
  partially_done: { label: 'Parcial', variant: 'secondary' },
  done: { label: 'Concluído', variant: 'default' },
  cancelled: { label: 'Cancelado', variant: 'destructive' },
  error: { label: 'Erro', variant: 'destructive' },
};

export default function ImportPage() {
  const navigate = useNavigate();
  const [batches, setBatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchBatches = async () => {
      setError(null);
      try {
        const { data, error } = await (supabase as any).from('import_batches')
          .select('*, client_portfolios(name)')
          .order('created_at', { ascending: false })
          .limit(50);
        if (error) throw error;
        setBatches(data || []);
      } catch (err: any) {
        setError(err?.message || 'Erro ao carregar importações.');
      } finally {
        setLoading(false);
      }
    };
    fetchBatches();
  }, []);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Importação de Carteiras</h1>
            <p className="text-sm text-muted-foreground mt-1">Histórico e gerenciamento de importações</p>
          </div>
          <Button className="gap-2" onClick={() => navigate('/import/wizard')}>
            <Plus className="h-4 w-4" /> Nova Importação
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <Card>
            <CardContent className="p-16 text-center text-destructive flex flex-col items-center gap-3">
              <AlertTriangle className="h-8 w-8" />
              <span>{error}</span>
            </CardContent>
          </Card>
        ) : batches.length === 0 ? (
          <Card>
            <CardContent className="p-16 text-center">
              <FileSpreadsheet className="h-14 w-14 text-muted-foreground mx-auto mb-4" />
              <h3 className="font-semibold text-lg mb-2">Nenhuma importação realizada</h3>
              <p className="text-sm text-muted-foreground mb-6">
                Importe sua primeira carteira de cobrança por planilha.
              </p>
              <Button onClick={() => navigate('/import/wizard')} className="gap-2">
                <Plus className="h-4 w-4" /> Iniciar Importação
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Arquivo</TableHead>
                  <TableHead>Carteira</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Importados</TableHead>
                  <TableHead className="text-right">Erros</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Data</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {batches.map((b: any) => {
                  const status = STATUS_CONFIG[b.status] || { label: b.status, variant: 'outline' as const };
                  return (
                    <TableRow key={b.id} className="cursor-pointer hover:bg-muted/50">
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <FileSpreadsheet className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span className="text-sm font-medium truncate max-w-[200px]">{b.file_name}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{b.client_portfolios?.name || '—'}</TableCell>
                      <TableCell className="text-sm text-right">{b.total_rows}</TableCell>
                      <TableCell className="text-sm text-right font-medium">
                        {b.valid_rows ?? b.imported_rows ?? 0}
                      </TableCell>
                      <TableCell className="text-sm text-right text-destructive">{b.invalid_rows || 0}</TableCell>
                      <TableCell>
                        <Badge variant={status.variant} className="text-[10px]">{status.label}</Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                        {new Date(b.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </AppLayout>
  );
}
