import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Loader2, CheckCircle, XCircle } from 'lucide-react';

interface ProcessingStepProps {
  totalRows: number;
  progress: number;
  processedRows: number;
  status: string;
  errorMessage?: string | null;
  onCancel: () => void;
}

export function ProcessingStep({
  totalRows,
  progress,
  processedRows,
  status,
  errorMessage,
  onCancel,
}: ProcessingStepProps) {
  return (
    <Card>
      <CardContent className="p-10 flex flex-col items-center text-center">
        {status === 'processing' && (
          <>
            <Loader2 className="h-14 w-14 animate-spin text-primary mb-4" />
            <h3 className="font-semibold text-lg mb-2">Importando registros...</h3>
            <p className="text-sm text-muted-foreground mb-1">{processedRows} de {totalRows} processados</p>
            <Progress value={progress} className="h-3 w-full max-w-md my-4" />
            <p className="text-xs text-muted-foreground mb-4">{progress}% concluído</p>
            <Button variant="outline" size="sm" onClick={onCancel}>Cancelar importação</Button>
          </>
        )}
        {status === 'done' && (
          <>
            <CheckCircle className="h-14 w-14 text-emerald-500 mb-4" />
            <h3 className="font-semibold text-lg">Importação concluída!</h3>
            <p className="text-sm text-muted-foreground mt-1">Veja o relatório detalhado abaixo.</p>
          </>
        )}
        {status === 'error' && (
          <>
            <XCircle className="h-14 w-14 text-destructive mb-4" />
            <h3 className="font-semibold text-lg">Erro na importação</h3>
            <p className="text-sm text-muted-foreground mt-1">
              {errorMessage?.trim()
                ? errorMessage
                : 'Ocorreu um erro durante o processamento. Verifique a mensagem no canto da tela ou o console.'}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
