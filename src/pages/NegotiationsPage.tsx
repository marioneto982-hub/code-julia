import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { HandCoins, Search, CheckCircle, XCircle, Clock, AlertTriangle } from 'lucide-react';
import { useNegotiationTrails, usePendingApprovalProposals, useApproveProposal } from '@/hooks/useNegotiation';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

function currency(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  no_negotiation: { label: 'Sem negociação', color: 'bg-muted text-muted-foreground' },
  in_approach: { label: 'Em abordagem', color: 'bg-blue-100 text-blue-800' },
  proposal_sent: { label: 'Proposta enviada', color: 'bg-teal-100 text-teal-800' },
  counter_proposal_received: { label: 'Contraproposta', color: 'bg-purple-100 text-purple-800' },
  promise_registered: { label: 'Promessa', color: 'bg-amber-100 text-amber-800' },
  agreement_formalized: { label: 'Acordo', color: 'bg-emerald-100 text-emerald-800' },
  awaiting_payment: { label: 'Aguardando pgto', color: 'bg-amber-100 text-amber-800' },
  partially_paid: { label: 'Pago parcial', color: 'bg-teal-100 text-teal-800' },
  fully_paid: { label: 'Pago total', color: 'bg-emerald-100 text-emerald-800' },
  broken: { label: 'Quebrado', color: 'bg-red-100 text-red-800' },
  closed: { label: 'Encerrado', color: 'bg-muted text-muted-foreground' },
  lost: { label: 'Perdido', color: 'bg-red-100 text-red-800' },
};

export default function NegotiationsPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const { data: trails = [], isLoading, isError } = useNegotiationTrails(statusFilter ? { status: statusFilter } : undefined);
  const { data: pendingApprovals = [] } = usePendingApprovalProposals();
  const approve = useApproveProposal();
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [selectedProposal, setSelectedProposal] = useState<any>(null);
  const [approvalNotes, setApprovalNotes] = useState('');

  const filtered = trails.filter(t => {
    if (!search) return true;
    const name = t.collection_cases?.debtors?.name || '';
    const doc = t.collection_cases?.debtors?.document_number || '';
    return name.toLowerCase().includes(search.toLowerCase()) || doc.includes(search);
  });

  // Status summary
  const statusCounts: Record<string, number> = {};
  trails.forEach(t => { statusCounts[t.status] = (statusCounts[t.status] || 0) + 1; });

  const handleApproval = async (approved: boolean) => {
    if (!selectedProposal) return;
    try {
      await approve.mutateAsync({
        action: 'approve_proposal', tenant_id: selectedProposal.tenant_id,
        trail_id: selectedProposal.trail_id, proposal_id: selectedProposal.id,
        user_id: user?.id, approved, notes: approvalNotes,
      });
      toast.success(approved ? 'Proposta aprovada' : 'Proposta recusada');
      setApprovalOpen(false);
    } catch (e: any) { toast.error(e.message); }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Painel de Negociações</h1>
          <p className="text-sm text-muted-foreground mt-1">{trails.length} trilhas de negociação</p>
        </div>

        {/* Status cards */}
        <div className="flex flex-wrap gap-2">
          {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
            const count = statusCounts[key] || 0;
            if (count === 0 && key !== 'no_negotiation') return null;
            return (
              <Button key={key} variant={statusFilter === key ? 'default' : 'outline'} size="sm" className="text-xs"
                onClick={() => setStatusFilter(statusFilter === key ? '' : key)}>
                {cfg.label} ({count})
              </Button>
            );
          })}
        </div>

        {/* Pending approvals */}
        {pendingApprovals.length > 0 && (
          <Card className="border-amber-300">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-amber-700">Aprovações Pendentes ({pendingApprovals.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {pendingApprovals.map(p => (
                  <div key={p.id} className="flex items-center justify-between p-3 rounded-md border bg-amber-50">
                    <div>
                      <p className="text-sm font-medium">Proposta #{p.proposal_number} — {currency(p.proposed_value)}</p>
                      <p className="text-xs text-muted-foreground">{p.collection_cases?.debtors?.name} · Desconto: {p.discount_percent}% · {p.installments || 1}x</p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" className="text-xs" onClick={() => { setSelectedProposal(p); setApprovalNotes(''); setApprovalOpen(true); }}>Revisar</Button>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Filters */}
        <div className="flex gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por devedor ou CPF..." className="pl-9" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>

        {/* Table */}
        {isLoading ? <Skeleton className="h-64 w-full" /> : isError ? (
          <Card><CardContent className="p-8 text-center text-destructive flex items-center justify-center gap-2">
            <AlertTriangle className="h-4 w-4" /> Erro ao carregar negociações. Tente novamente.
          </CardContent></Card>
        ) : filtered.length === 0 ? (
          <Card><CardContent className="p-8 text-center text-muted-foreground">Nenhuma negociação encontrada</CardContent></Card>
        ) : (
          <div className="border rounded-md overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="p-3 text-left text-xs font-medium">Devedor</th>
                  <th className="p-3 text-left text-xs font-medium">Status</th>
                  <th className="p-3 text-left text-xs font-medium">Dívida</th>
                  <th className="p-3 text-left text-xs font-medium">Estágio do Caso</th>
                  <th className="p-3 text-left text-xs font-medium">Última Atividade</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(t => {
                  const sc = STATUS_CONFIG[t.status] || STATUS_CONFIG.no_negotiation;
                  const cas = t.collection_cases;
                  return (
                    <tr key={t.id} className="border-t hover:bg-muted/30 cursor-pointer" onClick={() => navigate(`/cases/${t.case_id}/negotiation`)}>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <HandCoins className="h-4 w-4 text-muted-foreground" />
                          <div>
                            <p className="font-medium text-sm">{cas?.debtors?.name || '—'}</p>
                            <p className="text-[10px] text-muted-foreground">{cas?.debtors?.document_number || ''}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3"><span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${sc.color}`}>{sc.label}</span></td>
                      <td className="p-3 font-medium">{currency(cas?.total_debt || 0)}</td>
                      <td className="p-3"><Badge variant="outline" className="text-[10px]">{cas?.stage || '—'}</Badge></td>
                      <td className="p-3 text-xs text-muted-foreground">{new Date(t.last_activity_at).toLocaleDateString('pt-BR')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Approval dialog */}
      <Dialog open={approvalOpen} onOpenChange={setApprovalOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Revisar Proposta Excepcional</DialogTitle></DialogHeader>
          {selectedProposal && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">Valor:</span> <span className="font-medium">{currency(selectedProposal.proposed_value)}</span></div>
                <div><span className="text-muted-foreground">Desconto:</span> <span className="font-medium">{selectedProposal.discount_percent}%</span></div>
                <div><span className="text-muted-foreground">Parcelas:</span> <span className="font-medium">{selectedProposal.installments || 1}x</span></div>
                <div><span className="text-muted-foreground">Modalidade:</span> <span className="font-medium">{selectedProposal.modality}</span></div>
              </div>
              {selectedProposal.exceptional_justification && (
                <div className="p-2 bg-amber-50 rounded text-xs">{selectedProposal.exceptional_justification}</div>
              )}
              <div><label className="text-xs font-medium">Notas do aprovador</label><Textarea value={approvalNotes} onChange={e => setApprovalNotes(e.target.value)} rows={2} /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => handleApproval(false)} disabled={approve.isPending}><XCircle className="h-3.5 w-3.5 mr-1" /> Recusar</Button>
            <Button onClick={() => handleApproval(true)} disabled={approve.isPending}><CheckCircle className="h-3.5 w-3.5 mr-1" /> Aprovar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
