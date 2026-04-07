import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Bot, User, MessageSquare, Phone, Mail, StickyNote, Settings, Search, Inbox, AlertTriangle } from 'lucide-react';
import { InteractionTimeline } from '@/components/timeline/InteractionTimeline';
import { MessageComposer } from '@/components/timeline/MessageComposer';
import { useInboxCases } from '@/hooks/useInteractions';
import { resolveStage } from '@/lib/case-pipeline';

const channelIcons: Record<string, typeof MessageSquare> = {
  whatsapp: MessageSquare,
  email: Mail,
  call: Phone,
  internal_note: StickyNote,
  system_action: Settings,
};

const priorityBorderColors: Record<string, string> = {
  critica: 'border-l-destructive',
  alta: 'border-l-orange-500',
  media: 'border-l-amber-500',
  baixa: 'border-l-muted',
};

export default function InboxPage() {
  const { data: cases = [], isLoading, isError } = useInboxCases();
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const selectedCase = cases.find((c: any) => c.id === selectedCaseId) || (cases.length > 0 ? cases[0] : null);
  const activeCaseId = selectedCase?.id;

  const filteredCases = cases.filter((c: any) => {
    if (search) {
      const q = search.toLowerCase();
      const name = c.debtors?.name?.toLowerCase() || '';
      const doc = c.debtors?.document_number?.toLowerCase() || '';
      if (!name.includes(q) && !doc.includes(q) && !c.id.includes(q)) return false;
    }
    if (channelFilter !== 'all' && c.latestInteraction?.channel !== channelFilter) return false;
    return true;
  });

  return (
    <AppLayout>
      <div className="flex h-[calc(100vh-5rem)] -m-6">
        {/* Cases list */}
        <div className="w-80 border-r bg-card overflow-y-auto shrink-0 flex flex-col">
          <div className="p-3 border-b space-y-2">
            <div className="flex items-center gap-2">
              <Inbox className="h-4 w-4 text-primary" />
              <span className="font-semibold text-sm">Inbox</span>
              <Badge variant="secondary" className="text-[10px]">{cases.length}</Badge>
            </div>
            <div className="relative">
              <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Buscar devedor, CPF..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="h-8 text-xs pl-7"
              />
            </div>
            <div className="flex gap-1.5">
              <Select value={channelFilter} onValueChange={setChannelFilter}>
                <SelectTrigger className="h-7 text-xs flex-1">
                  <SelectValue placeholder="Canal" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos canais</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="email">E-mail</SelectItem>
                  <SelectItem value="call">Ligação</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {isLoading ? (
              <div className="p-3 space-y-3">
                {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-16 w-full" />)}
              </div>
            ) : isError ? (
              <div className="p-6 text-center text-sm text-destructive flex flex-col items-center gap-2">
                <AlertTriangle className="h-5 w-5" />
                Erro ao carregar casos. Tente novamente.
              </div>
            ) : filteredCases.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                Nenhum caso encontrado
              </div>
            ) : (
              filteredCases.map((c: any) => {
                const li = c.latestInteraction;
                const ChannelIcon = li ? (channelIcons[li.channel] || MessageSquare) : MessageSquare;
                const isSelected = c.id === activeCaseId;
                const isUnread = li?.read_status === 'unread';

                return (
                  <div
                    key={c.id}
                    className={`p-3 border-b border-l-4 cursor-pointer transition-colors ${
                      priorityBorderColors[c.priority || 'media'] || 'border-l-transparent'
                    } ${isSelected ? 'bg-accent/50' : 'hover:bg-muted/50'}`}
                    onClick={() => setSelectedCaseId(c.id)}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className={`text-sm truncate ${isUnread ? 'font-semibold' : 'font-medium'}`}>
                        {c.debtors?.name || 'Devedor'}
                      </span>
                      <div className="flex items-center gap-1">
                        {isUnread && <div className="w-2 h-2 rounded-full bg-primary" />}
                        <ChannelIcon className="h-3 w-3 text-muted-foreground" />
                      </div>
                    </div>
                    {li?.content && (
                      <p className="text-xs text-muted-foreground truncate mb-1">{li.content}</p>
                    )}
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary" className="text-[10px] h-4 px-1.5">
                        {resolveStage(c.stage)?.name || c.stage}
                      </Badge>
                      {li?.occurred_at && (
                        <span className="text-[10px] text-muted-foreground ml-auto">
                          {formatRelative(li.occurred_at)}
                        </span>
                      )}
                    </div>
                    {(li?.markers || []).length > 0 && (
                      <div className="flex gap-1 mt-1">
                        {li.markers.slice(0, 2).map((m: string) => (
                          <span key={m} className="text-[9px] px-1 py-0.5 rounded bg-muted text-muted-foreground">{m}</span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Timeline area */}
        <div className="flex-1 flex flex-col min-w-0">
          {activeCaseId && selectedCase ? (
            <>
              {/* Header */}
              <div className="h-14 border-b bg-card px-4 flex items-center justify-between shrink-0">
                <div>
                  <h2 className="font-semibold text-sm">{selectedCase.debtors?.name || 'Devedor'}</h2>
                  <p className="text-xs text-muted-foreground">
                    {selectedCase.debtors?.document_number} • {selectedCase.portfolios?.name || 'Sem carteira'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">
                    Score: {selectedCase.recovery_score || selectedCase.contact_score || 50}
                  </Badge>
                  <Badge variant="secondary" className="text-[10px]">
                    {resolveStage(selectedCase.stage)?.name || selectedCase.stage}
                  </Badge>
                </div>
              </div>

              {/* Timeline */}
              <div className="flex-1 overflow-y-auto p-4">
                <InteractionTimeline caseId={activeCaseId} />
              </div>

              {/* Composer */}
              <MessageComposer caseId={activeCaseId} tenantId={selectedCase.tenant_id} />
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm">
              {isLoading ? 'Carregando...' : 'Selecione um caso para ver a timeline'}
            </div>
          )}
        </div>

        {/* Case details sidebar */}
        {activeCaseId && selectedCase && (
          <div className="w-72 border-l bg-card overflow-y-auto p-4 space-y-4 hidden xl:block shrink-0">
            <h3 className="font-semibold text-sm">Detalhes do Caso</h3>
            <div className="space-y-3">
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Valor Total</p>
                <p className="text-lg font-bold">
                  {(selectedCase.total_debt || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Estágio</p>
                <Badge variant="secondary">{resolveStage(selectedCase.stage)?.name || selectedCase.stage}</Badge>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Prioridade</p>
                <Badge variant={selectedCase.priority === 'alta' || selectedCase.priority === 'critica' ? 'destructive' : 'secondary'}>
                  {selectedCase.priority || 'Média'}
                </Badge>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Status Contato</p>
                <span className="text-sm">{selectedCase.contact_status || 'Nunca contatado'}</span>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Negociação</p>
                <span className="text-sm">{selectedCase.negotiation_status || 'Sem negociação'}</span>
              </div>
              {selectedCase.next_action && (
                <div>
                  <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Próxima Ação</p>
                  <p className="text-sm">{selectedCase.next_action}</p>
                  {selectedCase.next_action_date && (
                    <p className="text-xs text-muted-foreground">
                      {new Date(selectedCase.next_action_date).toLocaleDateString('pt-BR')}
                    </p>
                  )}
                </div>
              )}
              <Button variant="outline" size="sm" className="w-full text-xs" asChild>
                <a href={`/cases/${selectedCase.id}`}>Ver caso completo →</a>
              </Button>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  );
}

function formatRelative(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'agora';
  if (mins < 60) return `${mins}min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
