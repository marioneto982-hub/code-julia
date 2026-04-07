import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Send, MessageSquare, Mail, Phone, StickyNote, Calendar, Paperclip } from 'lucide-react';
import { useCreateInteraction } from '@/hooks/useInteractions';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

interface Props {
  caseId: string;
  tenantId: string;
}

const channelOptions = [
  { value: 'whatsapp', label: 'WhatsApp', icon: MessageSquare },
  { value: 'email', label: 'E-mail', icon: Mail },
  { value: 'call', label: 'Ligação (registrar)', icon: Phone },
  { value: 'internal_note', label: 'Nota interna', icon: StickyNote },
];

const callResults = [
  { value: 'answered', label: 'Atendeu' },
  { value: 'no_answer', label: 'Não atendeu' },
  { value: 'voicemail', label: 'Caixa postal' },
  { value: 'invalid_number', label: 'Número inválido' },
  { value: 'refused', label: 'Recusou contato' },
];

const sentimentOptions = [
  { value: 'positive', label: 'Positivo' },
  { value: 'neutral', label: 'Neutro' },
  { value: 'negative', label: 'Negativo' },
  { value: 'hostile', label: 'Hostil' },
  { value: 'unresponsive', label: 'Sem resposta' },
];

export function MessageComposer({ caseId, tenantId }: Props) {
  const { user } = useAuth();
  const createInteraction = useCreateInteraction(caseId);
  const [channel, setChannel] = useState('whatsapp');
  const [content, setContent] = useState('');
  const [nextFollowup, setNextFollowup] = useState('');
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleDate, setScheduleDate] = useState('');

  // Call-specific
  const [callResult, setCallResult] = useState('answered');
  const [callDuration, setCallDuration] = useState('');
  const [sentiment, setSentiment] = useState('neutral');
  const [showCallDialog, setShowCallDialog] = useState(false);

  const isCall = channel === 'call';

  const handleSend = async () => {
    if (!content.trim()) return;

    if (isCall) {
      setShowCallDialog(true);
      return;
    }

    try {
      await createInteraction.mutateAsync({
        tenant_id: tenantId,
        channel: channel as any,
        content,
        emitter_type: channel === 'internal_note' ? 'human' : 'human',
        emitter_name: user?.email || 'Operador',
        emitter_id: user?.id,
        content_type: 'text',
        interaction_classification: channel === 'internal_note' ? 'internal' : 'contact_attempt',
        operational_sentiment: sentiment as any,
        delivery_status: channel === 'internal_note' ? 'delivered' : 'sent',
        read_status: channel === 'internal_note' ? 'not_applicable' : 'unread',
        created_by: user?.id,
        metadata: nextFollowup ? { next_followup_at: nextFollowup } : {},
      });
      toast.success(channel === 'internal_note' ? 'Nota registrada' : 'Mensagem registrada');
      setContent('');
      setNextFollowup('');
    } catch {
      toast.error('Erro ao registrar interação');
    }
  };

  const handleCallSubmit = async () => {
    try {
      await createInteraction.mutateAsync({
        tenant_id: tenantId,
        channel: 'call',
        content,
        emitter_type: 'human',
        emitter_name: user?.email || 'Operador',
        emitter_id: user?.id,
        content_type: 'text',
        interaction_classification: callResult === 'answered' ? 'response' : 'contact_attempt',
        operational_sentiment: sentiment as any,
        delivery_status: 'delivered',
        read_status: 'not_applicable',
        created_by: user?.id,
        metadata: {
          call_result: callResult,
          duration_seconds: callDuration ? parseInt(callDuration) * 60 : null,
          next_followup_at: nextFollowup || null,
        },
        markers: callResult === 'no_answer' ? ['no_response'] : callResult === 'answered' ? ['responded'] : [],
      });
      toast.success('Ligação registrada');
      setContent('');
      setCallResult('answered');
      setCallDuration('');
      setNextFollowup('');
      setSentiment('neutral');
      setShowCallDialog(false);
    } catch {
      toast.error('Erro ao registrar ligação');
    }
  };

  const ChannelIcon = channelOptions.find(c => c.value === channel)?.icon || MessageSquare;

  return (
    <>
      <div className="border-t bg-card p-3">
        {/* Channel selector */}
        <div className="flex items-center gap-1.5 mb-2">
          {channelOptions.map(opt => (
            <Button
              key={opt.value}
              variant={channel === opt.value ? 'default' : 'ghost'}
              size="sm"
              className="text-xs h-7 gap-1"
              onClick={() => setChannel(opt.value)}
            >
              <opt.icon className="h-3 w-3" />
              {opt.label}
            </Button>
          ))}
        </div>

        {/* Compose area */}
        <div className="flex gap-2">
          <div className="flex-1 space-y-2">
            <Textarea
              placeholder={isCall ? 'Resumo da ligação...' : channel === 'internal_note' ? 'Nota interna...' : 'Digite sua mensagem...'}
              value={content}
              onChange={e => setContent(e.target.value)}
              className="min-h-[40px] max-h-[120px] text-sm resize-none"
              rows={1}
            />
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3 w-3 text-muted-foreground" />
                <Input
                  type="datetime-local"
                  placeholder="Próximo follow-up"
                  value={nextFollowup}
                  onChange={e => setNextFollowup(e.target.value)}
                  className="h-7 text-xs w-48"
                />
              </div>
              <Select value={sentiment} onValueChange={setSentiment}>
                <SelectTrigger className="h-7 text-xs w-32">
                  <SelectValue placeholder="Sentimento" />
                </SelectTrigger>
                <SelectContent>
                  {sentimentOptions.map(s => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <Button
            size="icon"
            className="shrink-0 h-10 w-10"
            onClick={handleSend}
            disabled={!content.trim() || createInteraction.isPending}
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Call registration dialog */}
      <Dialog open={showCallDialog} onOpenChange={setShowCallDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar ligação</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Resultado</label>
                <Select value={callResult} onValueChange={setCallResult}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {callResults.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs font-medium">Duração (minutos)</label>
                <Input type="number" value={callDuration} onChange={e => setCallDuration(e.target.value)} placeholder="5" />
              </div>
            </div>
            <div>
              <label className="text-xs font-medium">Resumo</label>
              <Textarea value={content} onChange={e => setContent(e.target.value)} rows={3} />
            </div>
            <div>
              <label className="text-xs font-medium">Sentimento</label>
              <Select value={sentiment} onValueChange={setSentiment}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {sentimentOptions.map(s => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium">Próximo follow-up</label>
              <Input type="datetime-local" value={nextFollowup} onChange={e => setNextFollowup(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCallDialog(false)}>Cancelar</Button>
            <Button onClick={handleCallSubmit} disabled={createInteraction.isPending}>
              {createInteraction.isPending ? 'Salvando...' : 'Registrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
