import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Users, Copy, AlertTriangle, CheckCircle } from 'lucide-react';
import type { ValidatedRow } from '@/lib/import-utils';

interface DeduplicationStepProps {
  rows: ValidatedRow[];
}

export function DeduplicationStep({ rows }: DeduplicationStepProps) {
  const validRows = rows.filter(r => r.validationStatus !== 'invalid');
  const newRows = validRows.filter(r => r.duplicationStatus === 'new');
  const exactDups = validRows.filter(r => r.duplicationStatus === 'exact_duplicate');
  const possibleDups = validRows.filter(r => r.duplicationStatus === 'possible_duplicate');
  const conflicts = validRows.filter(r => r.duplicationStatus === 'conflict');
  const duplicates = [...exactDups, ...possibleDups, ...conflicts];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card><CardContent className="p-4 flex items-center gap-3">
          <CheckCircle className="h-6 w-6 text-emerald-500" />
          <div><p className="text-xl font-bold">{newRows.length}</p><p className="text-xs text-muted-foreground">Novos</p></div>
        </CardContent></Card>
        <Card><CardContent className="p-4 flex items-center gap-3">
          <Copy className="h-6 w-6 text-amber-500" />
          <div><p className="text-xl font-bold">{exactDups.length}</p><p className="text-xs text-muted-foreground">Duplicados exatos</p></div>
        </CardContent></Card>
        <Card><CardContent className="p-4 flex items-center gap-3">
          <Users className="h-6 w-6 text-blue-500" />
          <div><p className="text-xl font-bold">{possibleDups.length}</p><p className="text-xs text-muted-foreground">Possíveis</p></div>
        </CardContent></Card>
        <Card><CardContent className="p-4 flex items-center gap-3">
          <AlertTriangle className="h-6 w-6 text-destructive" />
          <div><p className="text-xl font-bold">{conflicts.length}</p><p className="text-xs text-muted-foreground">Conflitos</p></div>
        </CardContent></Card>
      </div>

      {duplicates.length > 0 ? (
        <div className="overflow-auto max-h-[300px] border rounded-lg">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>#</TableHead>
                <TableHead>Nome</TableHead>
                <TableHead>CPF/CNPJ</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {duplicates.map(row => (
                <TableRow key={row.rowNumber}>
                  <TableCell className="text-xs">{row.rowNumber}</TableCell>
                  <TableCell className="text-xs">{row.mappedData.name}</TableCell>
                  <TableCell className="text-xs font-mono">{row.mappedData.cpf_cnpj}</TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="text-[10px]">
                      {row.duplicationStatus === 'exact_duplicate' ? 'Duplicado exato' :
                       row.duplicationStatus === 'possible_duplicate' ? 'Possível duplicado' : 'Conflito'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <Card><CardContent className="p-8 text-center">
          <CheckCircle className="h-10 w-10 text-emerald-500 mx-auto mb-3" />
          <p className="font-medium">Nenhuma duplicidade detectada</p>
          <p className="text-sm text-muted-foreground mt-1">Todos os registros são únicos dentro do arquivo.</p>
        </CardContent></Card>
      )}

      <p className="text-xs text-muted-foreground">
        * Verificação realizada dentro do arquivo. Deduplicação contra a base existente será feita durante o processamento.
      </p>
    </div>
  );
}
