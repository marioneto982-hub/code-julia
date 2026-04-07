import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FileText } from 'lucide-react';
import type { CaseDocument } from '@/hooks/useCaseData';

interface Props {
  documents: CaseDocument[];
  isLoading: boolean;
}

const typeLabels: Record<string, string> = {
  contract: 'Contrato',
  notification: 'Notificação',
  receipt: 'Comprovante',
  power_of_attorney: 'Procuração',
  other: 'Outro',
};

export function CaseDocuments({ documents, isLoading }: Props) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Documentos ({documents.length})</CardTitle>
      </CardHeader>
      <CardContent>
        {isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> :
        documents.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum documento vinculado</p> : (
          <div className="space-y-2">
            {documents.map(d => (
              <div key={d.id} className="flex items-center gap-3 p-3 rounded-md border">
                <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{d.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {typeLabels[d.type] || d.type} · {new Date(d.created_at).toLocaleDateString('pt-BR')}
                  </p>
                  {d.description && <p className="text-xs text-muted-foreground mt-0.5">{d.description}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
