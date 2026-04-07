import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  MessageSquare, Mail, Phone, StickyNote, Bot, Settings, CheckCircle,
  FileText, Barcode, ChevronDown, ChevronUp, Download, SmilePlus, Frown,
  Meh, AlertTriangle, Clock, Send,
} from 'lucide-react';
import type { CaseInteraction } from '@/hooks/useInteractions';
import { useCaseInteractions, useInteractionRealtime } from '@/hooks/useInteractions';

const channelConfig: Record<string, { icon: typeof MessageSquare; label: string; color: string }> = {
  whatsapp: { icon: MessageSquare, label: 'WhatsApp', color: 'text-green-600' },
  email: { icon: Mail, label: 'E-mail', color: 'text-blue-600' },
  call: { icon: Phone, label: 'Ligação', color: 'text-purple-600' },
  internal_note: { icon: StickyNote, label: 'Nota interna', color: 'text-muted-foreground' },
  automated_action: { icon: Bot, label: 'Ação automatizada', color: 'text-teal-600' },
  system_action: { icon: Settings, label: 'Sistema', color: 'text-muted-foreground' },
  approval: { icon: CheckCircle, label: 'Aprovação', color: 'text-amber-600' },
  document_sent: { icon: FileText, label: 'Documento', color: 'text-blue-600' },
  boleto_sent: { icon: Barcode, label: 'Boleto', color: 'text-orange-600' },
};

const sentimentConfig: Record<string, { icon: typeof SmilePlus; label: string; cls: string }> = {
  positive: { icon: SmilePlus, label: 'Positivo', cls: 'text-green-600' },
  neutral: { icon: Meh, label: 'Neutro', cls: 'text-muted-foreground' },
  negative: { icon: Frown, label: 'Negativo', cls: 'text-orange-500' },
  hostile: { icon: AlertTriangle, label: 'Hostil', cls: 'text-destructive' },
  unresponsive: { icon: Clock, label: 'Sem resposta', cls: 'text-muted-foreground' },
};

const markerColors: Record<string, string> = {
  no_response: 'bg-destructive/10 text-destructive',
  responded: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400',
  viewed: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400',
  promise_made: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  impasse: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400',
  hostility: 'bg-destructive/10 text-destructive',
  contestation: 'bg-destructive/10 text-destructive',
  escalated: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400',
};

const markerLabels: Record<string, string> = {
  no_response: 'Sem resposta', responded: 'Respondeu', viewed: 'Visualizou',
  promise_made: 'Promessa feita', impasse: 'Impasse', hostility: 'Hostilidade',
  contestation: 'Contestação', escalated: 'Escalado',
};

const classificationLabels: Record<string, string> = {
  contact_attempt: 'Tentativa de contato', response: 'Resposta', negotiation: 'Negociação',
  promise: 'Promessa', agreement: 'Acordo', document: 'Documento', payment: 'Pagamento',
  escalation: 'Escalação', internal: 'Interno', system: 'Sistema',
};

const deliveryIcons: Record<string, string> = {
  sent: '✓', delivered: '✓✓', failed: '✗', pending: '⏳',
};

function groupByDate(interactions: CaseInteraction[]): Map<string, CaseInteraction[]> {
  const groups = new Map<string, CaseInteraction[]>();
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86400000).toDateString();

  interactions.forEach(i => {
    const d = new Date(i.occurred_at).toDateString();
    let label: string;
    if (d === today) label = 'Hoje';
    else if (d === yesterday) label = 'Ontem';
    else label = new Date(i.occurred_at).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });

    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(i);
  });
  return groups;
}

interface Props {
  caseId: string;
  compact?: boolean;
}

const channelFilters = [
  { key: '', label: 'Todos' },
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'email', label: 'E-mail' },
  { key: 'call', label: 'Ligação' },
  { key: 'internal_note', label: 'Notas' },
  { key: 'system_action', label: 'Sistema' },
];

export function InteractionTimeline({ caseId, compact }: Props) {
  const [channelFilter, setChannelFilter] = useState('');
  const [emitterFilter, setEmitterFilter] = useState('');
  const [expandedOlder, setExpandedOlder] = useState(false);

  useInteractionRealtime(caseId);

  const { data: interactions = [], isLoading } = useCaseInteractions(caseId, {
    channel: channelFilter || undefined,
    emitterType: emitterFilter || undefined,
  });

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map(i => <Skeleton key={i} className="h-24 w-full" />)}
      </div>
    );
  }

  const grouped = groupByDate(interactions);
  const groupEntries = Array.from(grouped.entries());
  const visibleGroups = expandedOlder ? groupEntries : groupEntries.slice(0, 3);
  const hasMore = groupEntries.length > 3;

  return (
    <div className="space-y-3">
      {/* Filters */}
      {!compact && (
        <div className="flex flex-wrap gap-1.5">
          {channelFilters.map(f => (
            <Button
              key={f.key}
              variant={channelFilter === f.key ? 'default' : 'outline'}
              size="sm"
              className="text-xs h-7"
              onClick={() => setChannelFilter(f.key)}
            >
              {f.label}
            </Button>
          ))}
          <div className="border-l mx-1" />
          {[{ key: '', label: 'Todos' }, { key: 'human', label: 'Humano' }, { key: 'ai', label: 'IA' }, { key: 'system', label: 'Sistema' }].map(f => (
            <Button
              key={f.key}
              variant={emitterFilter === f.key ? 'default' : 'outline'}
              size="sm"
              className="text-xs h-7"
              onClick={() => setEmitterFilter(f.key)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      )}

      {interactions.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-sm text-muted-foreground">Nenhuma interação registrada</p>
          </CardContent>
        </Card>
      ) : (
        <div className="relative">
          {/* Central line */}
          <div className="absolute left-5 top-0 bottom-0 w-px bg-border" />

          {visibleGroups.map(([dateLabel, items]) => (
            <div key={dateLabel} className="mb-4">
              {/* Date separator */}
              <div className="relative flex items-center mb-3 pl-12">
                <div className="absolute left-3 w-5 h-5 rounded-full bg-muted border-2 border-background flex items-center justify-center z-10">
                  <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground" />
                </div>
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider bg-background pr-3">
                  {dateLabel}
                </span>
                <div className="flex-1 h-px bg-border" />
              </div>

              {items.map(interaction => (
                <InteractionBlock key={interaction.id} interaction={interaction} />
              ))}
            </div>
          ))}

          {hasMore && !expandedOlder && (
            <div className="pl-12">
              <Button variant="ghost" size="sm" className="text-xs gap-1" onClick={() => setExpandedOlder(true)}>
                <ChevronDown className="h-3 w-3" /> Expandir histórico anterior ({groupEntries.length - 3} dias)
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function InteractionBlock({ interaction }: { interaction: CaseInteraction }) {
  const ch = channelConfig[interaction.channel] || channelConfig.system_action;
  const Icon = ch.icon;
  const sentiment = interaction.operational_sentiment ? sentimentConfig[interaction.operational_sentiment] : null;

  const isSystem = interaction.channel === 'system_action';
  const isNote = interaction.channel === 'internal_note';
  const isMarco = ['promise', 'agreement', 'payment', 'escalation'].includes(interaction.interaction_classification);

  // System action: compact
  if (isSystem) {
    return (
      <div className="relative flex items-center gap-3 pl-12 mb-2">
        <div className="absolute left-3 w-5 h-5 rounded-full bg-muted border border-border flex items-center justify-center z-10">
          <Settings className="h-2.5 w-2.5 text-muted-foreground" />
        </div>
        <div className="flex-1 flex items-center gap-2 py-1.5 px-3 rounded bg-muted/50 text-xs text-muted-foreground">
          <span>{interaction.content}</span>
          <span className="ml-auto text-[10px]">{formatTime(interaction.occurred_at)}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="relative pl-12 mb-3">
      {/* Channel icon on line */}
      <div className={`absolute left-3 w-5 h-5 rounded-full border-2 border-background flex items-center justify-center z-10 ${
        isMarco ? 'bg-primary' : isNote ? 'bg-amber-100 dark:bg-amber-900/40' : 'bg-card border-border'
      }`}>
        <Icon className={`h-2.5 w-2.5 ${isMarco ? 'text-primary-foreground' : ch.color}`} />
      </div>

      <div className={`rounded-lg border p-3 ${
        isNote ? 'bg-amber-50/50 border-amber-200 dark:bg-amber-900/10 dark:border-amber-800/30' :
        isMarco ? 'border-primary/30 bg-primary/5' :
        'bg-card'
      }`}>
        {/* Header */}
        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
          <span className="text-xs font-medium">{interaction.emitter_name || 'Sistema'}</span>
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
            {interaction.emitter_type === 'ai' ? 'IA' : interaction.emitter_type === 'system' ? 'Sistema' : 'Humano'}
          </Badge>
          <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
            {ch.label}
          </Badge>
          {isMarco && (
            <Badge className="text-[10px] px-1.5 py-0 h-4 bg-primary/20 text-primary border-0">
              Marco
            </Badge>
          )}
          {isNote && (
            <Badge className="text-[10px] px-1.5 py-0 h-4 bg-amber-200/50 text-amber-700 dark:text-amber-400 border-0">
              Interno
            </Badge>
          )}
          <span className="text-[10px] text-muted-foreground ml-auto" title={new Date(interaction.occurred_at).toLocaleString('pt-BR')}>
            {formatTime(interaction.occurred_at)}
          </span>
        </div>

        {/* Content */}
        {interaction.content && (
          <p className="text-sm leading-relaxed mb-2 whitespace-pre-wrap">{interaction.content}</p>
        )}

        {/* Footer */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Delivery status */}
          {interaction.delivery_status && interaction.delivery_status !== 'sent' && (
            <span className="text-[10px] text-muted-foreground">
              {deliveryIcons[interaction.delivery_status]} {interaction.delivery_status === 'delivered' ? 'Entregue' : interaction.delivery_status === 'failed' ? 'Falhou' : 'Pendente'}
            </span>
          )}

          {/* Read status */}
          {interaction.read_status === 'read' && (
            <span className="text-[10px] text-blue-600">👁 Lido</span>
          )}

          {/* Classification */}
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">
            {classificationLabels[interaction.interaction_classification] || interaction.interaction_classification}
          </Badge>

          {/* Sentiment */}
          {sentiment && sentiment.label !== 'Neutro' && (
            <span className={`text-[10px] flex items-center gap-0.5 ${sentiment.cls}`}>
              <sentiment.icon className="h-3 w-3" /> {sentiment.label}
            </span>
          )}

          {/* Markers */}
          {(interaction.markers || []).map(m => (
            <span key={m} className={`text-[10px] px-1.5 py-0.5 rounded-full ${markerColors[m] || 'bg-muted text-muted-foreground'}`}>
              {markerLabels[m] || m}
            </span>
          ))}
        </div>

        {/* Suggested next action */}
        {interaction.suggested_next_action && (
          <div className="mt-2 pt-2 border-t">
            <span className="text-[10px] text-muted-foreground">Próxima ação sugerida:</span>
            <Badge variant="secondary" className="text-[10px] ml-1 cursor-pointer hover:bg-accent">
              {interaction.suggested_next_action}
            </Badge>
          </div>
        )}
      </div>
    </div>
  );
}

function formatTime(dateStr: string): string {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'agora';
  if (mins < 60) return `${mins}min atrás`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h atrás`;
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
