import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useCreateCaseNote, type CaseNote } from '@/hooks/useCaseData';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

interface Props {
  caseId: string;
  tenantId: string;
  notes: CaseNote[];
  isLoading: boolean;
  showForm: boolean;
  onToggleForm: (v: boolean) => void;
}

export function CaseNotes({ caseId, tenantId, notes, isLoading, showForm, onToggleForm }: Props) {
  const { user } = useAuth();
  const create = useCreateCaseNote(caseId);
  const [content, setContent] = useState('');

  const handleSubmit = async () => {
    if (!content.trim()) { toast.error('Escreva uma nota'); return; }
    try {
      await create.mutateAsync({ tenant_id: tenantId, content: content.trim(), created_by: user?.id });
      toast.success('Nota salva');
      setContent('');
      onToggleForm(false);
    } catch { toast.error('Erro ao salvar nota'); }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Notas Internas ({notes.length})</CardTitle>
      </CardHeader>
      <CardContent>
        {(showForm || notes.length === 0) && (
          <div className="space-y-2 mb-4">
            <Textarea
              placeholder="Escreva uma nota interna..."
              value={content}
              onChange={e => setContent(e.target.value)}
              rows={3}
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={handleSubmit} disabled={create.isPending || !content.trim()}>
                {create.isPending ? 'Salvando...' : 'Salvar nota'}
              </Button>
              {notes.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => { onToggleForm(false); setContent(''); }}>Cancelar</Button>
              )}
            </div>
          </div>
        )}
        {isLoading ? <p className="text-sm text-muted-foreground">Carregando...</p> :
        notes.length === 0 && !showForm ? <p className="text-sm text-muted-foreground">Nenhuma nota registrada</p> : (
          <div className="space-y-3">
            {notes.map(n => (
              <div key={n.id} className="p-3 rounded-md border bg-muted/30">
                <p className="text-sm whitespace-pre-wrap">{n.content}</p>
                <p className="text-[10px] text-muted-foreground mt-2">
                  {new Date(n.created_at).toLocaleString('pt-BR')}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
