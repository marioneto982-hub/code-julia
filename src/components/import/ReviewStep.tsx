import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { FileSpreadsheet, CheckCircle, AlertTriangle, XCircle } from 'lucide-react';
import type { ValidatedRow } from '@/lib/import-utils';

interface ReviewStepProps {
  rows: ValidatedRow[];
  globalStrategy: string;
  portfolioId: string;
  portfolios: { id: string; name: string }[];
  onPortfolioChange: (id: string) => void;
  importOnlyValid: boolean;
  onImportOnlyValidChange: (v: boolean) => void;
}

const STRATEGY_LABELS: Record<string, string> = {
  create_new: 'Criar Novo',
  update_debtor: 'Atualizar Devedor',
  consolidate_debt: 'Consolidar Dívida',
  mark_conflict: 'Marcar Conflito',
  ignore_duplicate: 'Ignorar Duplicados',
};

export function ReviewStep({ rows, globalStrategy, portfolioId, portfolios, onPortfolioChange, importOnlyValid, onImportOnlyValidChange }: ReviewStepProps) {
  const valid = rows.filter(r => r.validationStatus === 'valid').length;
  const alert = rows.filter(r => r.validationStatus === 'alert').length;
  const invalid = rows.filter(r => r.validationStatus === 'invalid').length;
  const dups = rows.filter(r => r.duplicationStatus !== 'new').length;

  const toImport = importOnlyValid
    ? rows.filter(r => r.validationStatus === 'valid' && !(r.duplicationStatus === 'exact_duplicate' && globalStrategy === 'ignore_duplicate')).length
    : rows.filter(r => r.validationStatus !== 'invalid' && !(r.duplicationStatus === 'exact_duplicate' && globalStrategy === 'ignore_duplicate')).length;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card><CardContent className="p-3 text-center">
          <FileSpreadsheet className="h-5 w-5 mx-auto text-primary mb-1" />
          <p className="text-lg font-bold">{rows.length}</p>
          <p className="text-[10px] text-muted-foreground">Total lidas</p>
        </CardContent></Card>
        <Card><CardContent className="p-3 text-center">
          <CheckCircle className="h-5 w-5 mx-auto text-emerald-500 mb-1" />
          <p className="text-lg font-bold">{valid}</p>
          <p className="text-[10px] text-muted-foreground">Válidas</p>
        </CardContent></Card>
        <Card><CardContent className="p-3 text-center">
          <AlertTriangle className="h-5 w-5 mx-auto text-amber-500 mb-1" />
          <p className="text-lg font-bold">{alert}</p>
          <p className="text-[10px] text-muted-foreground">Alertas</p>
        </CardContent></Card>
        <Card><CardContent className="p-3 text-center">
          <XCircle className="h-5 w-5 mx-auto text-destructive mb-1" />
          <p className="text-lg font-bold">{invalid}</p>
          <p className="text-[10px] text-muted-foreground">Inválidas</p>
        </CardContent></Card>
      </div>

      <Card>
        <CardContent className="p-4 space-y-4">
          <div>
            <Label className="text-sm font-medium">Carteira de destino *</Label>
            <Select value={portfolioId} onValueChange={onPortfolioChange}>
              <SelectTrigger className="mt-1">
                <SelectValue placeholder="Selecione a carteira" />
              </SelectTrigger>
              <SelectContent>
                {portfolios.map(p => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!portfolioId && <p className="text-xs text-destructive mt-1">Selecione uma carteira para continuar</p>}
          </div>

          <div className="flex items-center justify-between">
            <div>
              <Label className="text-sm">Importar apenas válidos</Label>
              <p className="text-xs text-muted-foreground">Excluir {alert} linhas com alerta</p>
            </div>
            <Switch checked={importOnlyValid} onCheckedChange={onImportOnlyValidChange} />
          </div>

          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Estratégia:</span>
            <Badge variant="outline">{STRATEGY_LABELS[globalStrategy]}</Badge>
          </div>

          {dups > 0 && (
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Duplicidades:</span>
              <Badge variant="secondary">{dups} linhas</Badge>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="bg-primary/5 border-primary/20">
        <CardContent className="p-4 text-center">
          <p className="text-sm">Serão importados</p>
          <p className="text-3xl font-bold text-primary my-1">{toImport}</p>
          <p className="text-sm text-muted-foreground">registros</p>
        </CardContent>
      </Card>
    </div>
  );
}
