import { Card, CardContent } from '@/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import type { ValidatedRow } from '@/lib/import-utils';

const STRATEGIES = [
  { id: 'create_new', label: 'Criar Novo', description: 'Sempre criar novo devedor e caso, mesmo se existir registro similar', icon: '➕' },
  { id: 'update_debtor', label: 'Atualizar Devedor', description: 'Atualizar dados cadastrais do devedor existente, criar novo caso de dívida', icon: '🔄' },
  { id: 'consolidate_debt', label: 'Consolidar Dívida', description: 'Mesclar valor com dívida existente do mesmo devedor', icon: '📊' },
  { id: 'mark_conflict', label: 'Marcar Conflito', description: 'Não importar automaticamente; sinalizar para revisão manual', icon: '⚠️' },
  { id: 'ignore_duplicate', label: 'Ignorar Duplicados', description: 'Pular linhas com duplicidade detectada', icon: '🚫' },
];

interface StrategyStepProps {
  globalStrategy: string;
  onStrategyChange: (strategy: string) => void;
  rows: ValidatedRow[];
}

export function StrategyStep({ globalStrategy, onStrategyChange, rows }: StrategyStepProps) {
  const dupCount = rows.filter(r => r.duplicationStatus !== 'new').length;
  const newCount = rows.filter(r => r.duplicationStatus === 'new' && r.validationStatus !== 'invalid').length;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Badge variant="outline" className="gap-1">✅ {newCount} novos</Badge>
        {dupCount > 0 && <Badge variant="secondary" className="gap-1">⚠️ {dupCount} com duplicidade</Badge>}
      </div>

      <Card>
        <CardContent className="p-4">
          <h3 className="font-semibold text-sm mb-4">Estratégia Global de Importação</h3>
          <RadioGroup value={globalStrategy} onValueChange={onStrategyChange} className="space-y-2">
            {STRATEGIES.map(s => (
              <div key={s.id} className="flex items-start gap-3 p-3 rounded-lg border hover:bg-muted/50 transition-colors">
                <RadioGroupItem value={s.id} id={`strategy-${s.id}`} className="mt-0.5" />
                <Label htmlFor={`strategy-${s.id}`} className="cursor-pointer flex-1">
                  <p className="font-medium text-sm">{s.icon} {s.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{s.description}</p>
                </Label>
              </div>
            ))}
          </RadioGroup>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        A estratégia será aplicada globalmente a todos os registros. Registros sem duplicidade serão sempre criados como novos.
      </p>
    </div>
  );
}
