import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Download, ArrowLeft, CheckCircle, AlertTriangle, XCircle, Clock, FileSpreadsheet, Hash } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { ValidatedRow } from '@/lib/import-utils';

interface ImportReportProps {
  results: {
    totalRows: number;
    importedRows: number;
    alertRows: number;
    invalidRows: number;
    duplicateRows: number;
    conflictRows: number;
    batchId: string;
    duration: number;
    importErrors?: Array<{ rowNumber: number; error: string }>;
  };
  validatedRows: ValidatedRow[];
}

export function ImportReport({ results, validatedRows }: ImportReportProps) {
  const navigate = useNavigate();

  const exportCSV = () => {
    const header = 'Linha,Nome,CPF/CNPJ,Valor,Status Validação,Status Duplicação,Score,Erros';
    const csvRows = validatedRows.map(r =>
      `${r.rowNumber},"${r.mappedData.name || ''}","${r.mappedData.cpf_cnpj || ''}","${r.mappedData.original_value || ''}",${r.validationStatus},${r.duplicationStatus},${r.qualityScore},"${r.errors.map(e => e.message).join('; ')}"`
    );
    const csv = [header, ...csvRows].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-importacao-${results.batchId?.slice(0, 8) || 'export'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        <Card><CardContent className="p-4 flex items-center gap-3">
          <CheckCircle className="h-8 w-8 text-emerald-500 shrink-0" />
          <div><p className="text-2xl font-bold text-emerald-600">{results.importedRows}</p><p className="text-xs text-muted-foreground">Importados com sucesso</p></div>
        </CardContent></Card>
        <Card><CardContent className="p-4 flex items-center gap-3">
          <AlertTriangle className="h-8 w-8 text-amber-500 shrink-0" />
          <div><p className="text-2xl font-bold text-amber-600">{results.alertRows}</p><p className="text-xs text-muted-foreground">Com alerta</p></div>
        </CardContent></Card>
        <Card><CardContent className="p-4 flex items-center gap-3">
          <XCircle className="h-8 w-8 text-destructive shrink-0" />
          <div><p className="text-2xl font-bold text-destructive">{results.invalidRows}</p><p className="text-xs text-muted-foreground">Inválidas (ignoradas)</p></div>
        </CardContent></Card>
        <Card><CardContent className="p-4 flex items-center gap-3">
          <FileSpreadsheet className="h-8 w-8 text-primary shrink-0" />
          <div><p className="text-2xl font-bold">{results.totalRows}</p><p className="text-xs text-muted-foreground">Total lidas</p></div>
        </CardContent></Card>
        <Card><CardContent className="p-4 flex items-center gap-3">
          <Hash className="h-8 w-8 text-muted-foreground shrink-0" />
          <div><p className="text-2xl font-bold">{results.duplicateRows}</p><p className="text-xs text-muted-foreground">Duplicadas</p></div>
        </CardContent></Card>
        <Card><CardContent className="p-4 flex items-center gap-3">
          <Clock className="h-8 w-8 text-muted-foreground shrink-0" />
          <div><p className="text-2xl font-bold">{Math.round(results.duration / 1000)}s</p><p className="text-xs text-muted-foreground">Tempo total</p></div>
        </CardContent></Card>
      </div>

      {results.batchId && (
        <p className="text-xs text-muted-foreground">Lote ID: <span className="font-mono">{results.batchId.slice(0, 8)}</span></p>
      )}

      {results.importErrors && results.importErrors.length > 0 && (
        <Card className="border-destructive/20">
          <CardContent className="p-4 space-y-2">
            <p className="text-sm font-semibold text-destructive">
              {results.importErrors.length} falha(s) de persistência
            </p>
            <div className="space-y-1 text-xs text-muted-foreground">
              {results.importErrors.slice(0, 20).map(({ rowNumber, error }) => (
                <p key={`${rowNumber}-${error}`}>Linha {rowNumber}: {error}</p>
              ))}
              {results.importErrors.length > 20 && (
                <p>Exibindo 20 de {results.importErrors.length} erros.</p>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex gap-2">
        <Button variant="outline" size="sm" className="gap-2" onClick={exportCSV}>
          <Download className="h-4 w-4" /> Exportar relatório CSV
        </Button>
        <Button size="sm" className="gap-2" onClick={() => navigate('/import')}>
          <ArrowLeft className="h-4 w-4" /> Voltar ao histórico
        </Button>
      </div>
    </div>
  );
}
