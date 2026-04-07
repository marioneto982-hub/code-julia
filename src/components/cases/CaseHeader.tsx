import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ArrowLeft, MessageSquarePlus, ListTodo, StickyNote, MoreHorizontal, RefreshCw, MessageSquare } from 'lucide-react';
import { WhatsAppSendModal } from '@/components/whatsapp/WhatsAppSendModal';
import { useNavigate } from 'react-router-dom';
import { resolveStage, getStageColor, formatCurrency } from '@/lib/case-pipeline';
import type { CaseRecord } from '@/hooks/useCaseData';

interface Props {
  caseData: CaseRecord;
  onChangeStage: () => void;
  onRegisterContact: () => void;
  onCreateTask: () => void;
  onAddNote: () => void;
}

const priorityConfig: Record<string, { label: string; cls: string }> = {
  critical: { label: 'Crítica', cls: 'bg-red-600 text-white' },
  high: { label: 'Alta', cls: 'bg-orange-500 text-white' },
  alta: { label: 'Alta', cls: 'bg-orange-500 text-white' },
  medium: { label: 'Média', cls: 'bg-amber-400 text-amber-900' },
  media: { label: 'Média', cls: 'bg-amber-400 text-amber-900' },
  low: { label: 'Baixa', cls: 'bg-muted text-muted-foreground' },
  baixa: { label: 'Baixa', cls: 'bg-muted text-muted-foreground' },
};

function ScoreCircle({ score }: { score: number }) {
  const color = score >= 70 ? 'text-emerald-600' : score >= 40 ? 'text-amber-500' : 'text-red-500';
  const bg = score >= 70 ? 'border-emerald-200 bg-emerald-50' : score >= 40 ? 'border-amber-200 bg-amber-50' : 'border-red-200 bg-red-50';
  return (
    <div className={`flex items-center justify-center w-14 h-14 rounded-full border-2 ${bg}`}>
      <span className={`text-lg font-bold ${color}`}>{score}</span>
    </div>
  );
}

export function CaseHeader({ caseData, onChangeStage, onRegisterContact, onCreateTask, onAddNote }: Props) {
  const navigate = useNavigate();
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const stage = resolveStage(caseData.stage);
  const pri = priorityConfig[caseData.priority || 'medium'] || priorityConfig.medium;
  const debtorName = caseData.debtors?.name || 'Devedor';
  const portfolioName = caseData.client_portfolios?.name || '—';
  const daysInStage = Math.floor((Date.now() - new Date(caseData.updated_at).getTime()) / 86400000);
  const debtorPhone = caseData.debtors?.phone_primary || caseData.debtors?.phone_secondary || '';
  
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={() => navigate('/cases')} className="gap-1.5">
        <ArrowLeft className="h-4 w-4" /> Voltar para casos
      </Button>

      <div className="flex items-start gap-4 flex-wrap">
        <ScoreCircle score={caseData.recovery_score ?? 50} />

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <h1 className="text-xl font-bold tracking-tight">{debtorName}</h1>
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${getStageColor(stage.color)}`}>
              {stage.name}
            </span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${pri.cls}`}>
              {pri.label}
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
            <span>ID: {caseData.id.slice(0, 8)}</span>
            <span>Carteira: {portfolioName}</span>
            <span>{daysInStage} dia{daysInStage !== 1 ? 's' : ''} no estágio</span>
            <span>Criado: {new Date(caseData.created_at).toLocaleDateString('pt-BR')}</span>
            {caseData.total_debt != null && <span className="font-semibold text-foreground">{formatCurrency(caseData.total_debt)}</span>}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button size="sm" variant="outline" onClick={onChangeStage} className="gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" /> Alterar estágio
          </Button>
          <Button size="sm" variant="outline" onClick={onRegisterContact} className="gap-1.5">
            <MessageSquarePlus className="h-3.5 w-3.5" /> Contato
          </Button>
          <Button size="sm" variant="outline" onClick={onCreateTask} className="gap-1.5">
            <ListTodo className="h-3.5 w-3.5" /> Tarefa
          </Button>
          <Button size="sm" variant="outline" onClick={onAddNote} className="gap-1.5">
            <StickyNote className="h-3.5 w-3.5" /> Nota
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setWhatsappOpen(true)}
            className="gap-1.5 border-green-600/30 text-green-700 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-950/30"
          >
            <MessageSquare className="h-3.5 w-3.5" /> WhatsApp
          </Button>
        </div>
      </div>

      <WhatsAppSendModal
        open={whatsappOpen}
        onOpenChange={setWhatsappOpen}
        phone={debtorPhone}
        debtorName={debtorName}
        caseId={caseData.id}
        debtorId={caseData.debtor_id}
        debtValue={caseData.total_debt}
      />
    </div>
  );
}
