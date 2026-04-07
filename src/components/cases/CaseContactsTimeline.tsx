import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Phone, MessageSquare, Mail, Send, User, Plus } from 'lucide-react';
import type { CaseContact } from '@/hooks/useCaseData';
import { useCreateCaseContact } from '@/hooks/useCaseData';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

interface Props {
  caseId: string;
  tenantId: string;
  contacts: CaseContact[];
  isLoading: boolean;
  showForm: boolean;
  onToggleForm: (v: boolean) => void;
}

const channelIcons: Record<string, React.ReactNode> = {
  phone: <Phone className="h-3.5 w-3.5" />,
  whatsapp: <MessageSquare className="h-3.5 w-3.5" />,
  email: <Mail className="h-3.5 w-3.5" />,
  sms: <Send className="h-3.5 w-3.5" />,
  in_person: <User className="h-3.5 w-3.5" />,
};

const resultLabels: Record<string, string> = {
  answered: 'Atendeu', no_answer: 'Não atendeu', voicemail: 'Caixa postal',
  invalid_number: 'Número inválido', refused: 'Recusou contato', other: 'Outro',
};

const channelLabels: Record<string, string> = {
  phone: 'Telefone', whatsapp: 'WhatsApp', email: 'E-mail',
  sms: 'SMS', letter: 'Carta', in_person: 'Presencial', other: 'Outro',
};

export function CaseContactsTimeline({ caseId, tenantId, contacts, isLoading, showForm, onToggleForm }: Props) {
  const { user } = useAuth();
  const createContact = useCreateCaseContact(caseId);
  const [form, setForm] = useState({ channel: 'phone', result: 'answered', summary: '', next_followup_at: '' });

  const handleSubmit = async () => {
    if (!form.channel || !form.result) return;
    try {
      await createContact.mutateAsync({
        tenant_id: tenantId,
        channel: form.channel,
        result: form.result,
        contacted_at: new Date().toISOString(),
        summary: form.summary || undefined,
        next_followup_at: form.next_followup_at || undefined,
        created_by: user?.id,
      });
      toast.success('Contato registrado');
      onToggleForm(false);
      setForm({ channel: 'phone', result: 'answered', summary: '', next_followup_at: '' });
    } catch {
      toast.error('Erro ao registrar contato');
    }
  };

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm">Histórico de Contatos ({contacts.length})</CardTitle>
            <Button size="sm" variant="outline" onClick={() => onToggleForm(true)} className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Registrar contato
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Carregando...</p>
          ) : contacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum contato registrado</p>
          ) : (
            <div className="space-y-3">
              {contacts.map(c => (
                <div key={c.id} className="flex gap-3 p-3 rounded-md border">
                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-muted shrink-0">
                    {channelIcons[c.channel] || <Phone className="h-3.5 w-3.5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-xs font-medium">{channelLabels[c.channel] || c.channel}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted">{resultLabels[c.result] || c.result}</span>
                      {c.duration_seconds && <span className="text-[10px] text-muted-foreground">{Math.floor(c.duration_seconds / 60)}m{c.duration_seconds % 60}s</span>}
                    </div>
                    {c.summary && <p className="text-xs text-muted-foreground mt-1">{c.summary}</p>}
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {new Date(c.contacted_at).toLocaleString('pt-BR')}
                      {c.next_followup_at && <> · Próximo follow-up: {new Date(c.next_followup_at).toLocaleDateString('pt-BR')}</>}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showForm} onOpenChange={onToggleForm}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar contato</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Canal</label>
                <Select value={form.channel} onValueChange={v => setForm(f => ({ ...f, channel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(channelLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium">Resultado</label>
                <Select value={form.result} onValueChange={v => setForm(f => ({ ...f, result: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(resultLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium">Resumo</label>
              <Textarea value={form.summary} onChange={e => setForm(f => ({ ...f, summary: e.target.value }))} rows={3} />
            </div>
            <div>
              <label className="text-xs font-medium">Próximo follow-up</label>
              <Input type="datetime-local" value={form.next_followup_at} onChange={e => setForm(f => ({ ...f, next_followup_at: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => onToggleForm(false)}>Cancelar</Button>
            <Button onClick={handleSubmit} disabled={createContact.isPending}>
              {createContact.isPending ? 'Salvando...' : 'Registrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
