import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CheckCircle, AlertTriangle, XCircle, Filter } from 'lucide-react';
import type { ValidatedRow } from '@/lib/import-utils';

interface ValidationStepProps {
  rows: ValidatedRow[];
}

type FilterType = 'all' | 'valid' | 'alert' | 'invalid';

export function ValidationStep({ rows }: ValidationStepProps) {
  const [filter, setFilter] = useState<FilterType>('all');

  const valid = rows.filter(r => r.validationStatus === 'valid').length;
  const alert = rows.filter(r => r.validationStatus === 'alert').length;
  const invalid = rows.filter(r => r.validationStatus === 'invalid').length;

  const filtered = filter === 'all' ? rows : rows.filter(r => r.validationStatus === filter);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Card className="cursor-pointer hover:ring-2 ring-primary/50 transition-all" onClick={() => setFilter(f => f === 'valid' ? 'all' : 'valid')}>
          <CardContent className="p-4 flex items-center gap-3">
            <CheckCircle className="h-8 w-8 text-emerald-500" />
            <div><p className="text-2xl font-bold">{valid}</p><p className="text-xs text-muted-foreground">Válidas</p></div>
          </CardContent>
        </Card>
        <Card className="cursor-pointer hover:ring-2 ring-primary/50 transition-all" onClick={() => setFilter(f => f === 'alert' ? 'all' : 'alert')}>
          <CardContent className="p-4 flex items-center gap-3">
            <AlertTriangle className="h-8 w-8 text-amber-500" />
            <div><p className="text-2xl font-bold">{alert}</p><p className="text-xs text-muted-foreground">Com alerta</p></div>
          </CardContent>
        </Card>
        <Card className="cursor-pointer hover:ring-2 ring-primary/50 transition-all" onClick={() => setFilter(f => f === 'invalid' ? 'all' : 'invalid')}>
          <CardContent className="p-4 flex items-center gap-3">
            <XCircle className="h-8 w-8 text-destructive" />
            <div><p className="text-2xl font-bold">{invalid}</p><p className="text-xs text-muted-foreground">Inválidas</p></div>
          </CardContent>
        </Card>
      </div>

      {filter !== 'all' && (
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">Filtrando: {filter === 'valid' ? 'válidas' : filter === 'alert' ? 'alertas' : 'inválidas'}</span>
          <Button variant="ghost" size="sm" onClick={() => setFilter('all')}>Limpar</Button>
        </div>
      )}

      <div className="overflow-auto max-h-[400px] border rounded-lg">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">#</TableHead>
              <TableHead>Nome</TableHead>
              <TableHead>CPF/CNPJ</TableHead>
              <TableHead>Valor</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Score</TableHead>
              <TableHead>Erros</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.slice(0, 200).map(row => (
              <TableRow key={row.rowNumber} className={row.validationStatus === 'invalid' ? 'bg-destructive/5' : row.validationStatus === 'alert' ? 'bg-amber-500/5' : ''}>
                <TableCell className="text-xs font-mono">{row.rowNumber}</TableCell>
                <TableCell className="text-xs max-w-[150px] truncate">{row.mappedData.name || '—'}</TableCell>
                <TableCell className="text-xs font-mono">{row.mappedData.cpf_cnpj || '—'}</TableCell>
                <TableCell className="text-xs">{row.mappedData.original_value || '—'}</TableCell>
                <TableCell>
                  <Badge variant={row.validationStatus === 'valid' ? 'default' : row.validationStatus === 'alert' ? 'secondary' : 'destructive'} className="text-[10px]">
                    {row.validationStatus === 'valid' ? 'Válida' : row.validationStatus === 'alert' ? 'Alerta' : 'Inválida'}
                  </Badge>
                </TableCell>
                <TableCell>
                  <span className={`text-xs font-medium ${row.qualityScore >= 80 ? 'text-emerald-600' : row.qualityScore >= 60 ? 'text-amber-600' : 'text-destructive'}`}>
                    {row.qualityScore}%
                  </span>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">
                  {row.errors.map(e => e.message).join('; ') || '—'}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {filtered.length > 200 && (
        <p className="text-xs text-muted-foreground text-center">Exibindo 200 de {filtered.length} linhas</p>
      )}
    </div>
  );
}
