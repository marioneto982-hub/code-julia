import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  HandCoins, Plus, Clock, CheckCircle, XCircle, AlertTriangle, FileText, ShieldAlert,
  ArrowLeft, Send, CreditCard, BarChart3
} from 'lucide-react';
import { useCaseDetail } from '@/hooks/useCaseData';
import {
  useNegotiationTrail, useProposals, usePaymentPromises, useNegAgreements,
  useNegInstallments, useNegEvents, useObjections,
  useGetOrCreateTrail, useCreateProposal, useRegisterPromise,
  useFormalizeAgreement, useRegisterInstallmentPayment, useRegisterBreak,
  useRegisterObjection, useFulfillPromise,
  type Proposal, type PaymentPromise, type NegAgreement, type NegInstallment, type NegotiationEvent,
} from '@/hooks/useNegotiation';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

function currency(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }

const TRAIL_STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  no_negotiation: { label: 'Sem negociação', color: 'bg-muted text-muted-foreground' },
  in_approach: { label: 'Em abordagem', color: 'bg-blue-100 text-blue-800' },
  proposal_sent: { label: 'Proposta enviada', color: 'bg-teal-100 text-teal-800' },
  counter_proposal_received: { label: 'Contraproposta', color: 'bg-purple-100 text-purple-800' },
  promise_registered: { label: 'Promessa registrada', color: 'bg-amber-100 text-amber-800' },
  agreement_formalized: { label: 'Acordo formalizado', color: 'bg-emerald-100 text-emerald-800' },
  awaiting_payment: { label: 'Aguardando pagamento', color: 'bg-amber-100 text-amber-800' },
  partially_paid: { label: 'Pago parcial', color: 'bg-teal-100 text-teal-800' },
  fully_paid: { label: 'Pago total', color: 'bg-emerald-100 text-emerald-800' },
  broken: { label: 'Quebrado', color: 'bg-red-100 text-red-800' },
  closed: { label: 'Encerrado', color: 'bg-muted text-muted-foreground' },
  lost: { label: 'Perdido', color: 'bg-red-100 text-red-800' },
};

const EVENT_ICONS: Record<string, typeof Clock> = {
  trail_opened: HandCoins, proposal_created: Send, proposal_sent: Send,
  proposal_accepted: CheckCircle, proposal_refused: XCircle, proposal_expired: Clock,
  promise_registered: Clock, promise_fulfilled: CheckCircle, promise_broken: XCircle,
  agreement_formalized: FileText, installment_paid: CreditCard, installment_overdue: AlertTriangle,
  agreement_broken: XCircle, agreement_completed: CheckCircle,
  objection_registered: ShieldAlert, objection_resolved: CheckCircle,
  collection_reopened: AlertTriangle, approval_requested: Clock,
  approval_granted: CheckCircle, approval_refused: XCircle,
  status_changed: BarChart3, counter_proposal_received: HandCoins,
  counter_proposal_analyzed: CheckCircle, document_generated: FileText,
  alert_triggered: AlertTriangle,
};

export default function NegotiationDetailPage() {
  const { id: caseId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: caseData, isLoading: caseLoading } = useCaseDetail(caseId || '');
  const { data: trail, isLoading: trailLoading } = useNegotiationTrail(caseId || '');
  const { data: proposals = [] } = useProposals(trail?.id);
  const { data: promises = [] } = usePaymentPromises(trail?.id);
  const { data: agreements = [] } = useNegAgreements(trail?.id);
  const { data: objections = [] } = useObjections(trail?.id);
  const { data: events = [] } = useNegEvents(trail?.id);
  const activeAgreement = agreements.find(a => a.status === 'active');
  const { data: installments = [] } = useNegInstallments(activeAgreement?.id);

  const getOrCreate = useGetOrCreateTrail();
  const createProposal = useCreateProposal();
  const registerPromise = useRegisterPromise();
  const formalizeAgreement = useFormalizeAgreement();
  const registerPayment = useRegisterInstallmentPayment();
  const registerBreak = useRegisterBreak();
  const registerObj = useRegisterObjection();
  const fulfillPromise = useFulfillPromise();

  const [proposalOpen, setProposalOpen] = useState(false);
  const [promiseOpen, setPromiseOpen] = useState(false);
  const [objectionOpen, setObjectionOpen] = useState(false);
  const [breakOpen, setBreakOpen] = useState(false);
  const [breakTarget, setBreakTarget] = useState<{ type: string; id: string } | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [paymentInstId, setPaymentInstId] = useState('');

  // Proposal form
  const [pForm, setPForm] = useState({
    modality: 'upfront', proposed_value: '', discount_percent: '', installments: '1',
    entry_value: '', valid_until: '', sent_via: 'whatsapp', exceptional_justification: '',
  });
  // Promise form
  const [prForm, setPrForm] = useState({
    promised_value: '', promised_date: '', payment_channel: 'boleto',
    confirmation_channel: 'whatsapp', confirmation_transcript: '',
  });
  // Objection form
  const [oForm, setOForm] = useState({ objection_type: 'other' as string, description: '' });
  // Break form
  const [breakReason, setBreakReason] = useState('');
  // Payment form
  const [payForm, setPayForm] = useState({ paid_value: '', payment_channel: 'boleto' });

  const tenantId = caseData?.tenant_id || '';
  const totalDebt = caseData?.total_debt || 0;

  // Auto-create trail on mount
  useEffect(() => {
    if (caseData && !trail && !trailLoading) {
      getOrCreate.mutate({ action: 'get_or_create_trail', case_id: caseId, tenant_id: tenantId, user_id: user?.id });
    }
  }, [caseData, trail, trailLoading]);

  if (caseLoading || !caseData) {
    return <AppLayout><div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full" /></div></AppLayout>;
  }

  const st = TRAIL_STATUS_CONFIG[trail?.status || 'no_negotiation'] || TRAIL_STATUS_CONFIG.no_negotiation;
  const paidInstallments = installments.filter(i => i.status === 'paid');
  const bestOffer = proposals.length > 0 ? Math.min(...proposals.map(p => p.proposed_value)) : null;

  const handleCreateProposal = async () => {
    const pv = parseFloat(pForm.proposed_value);
    if (!pv) { toast.error('Informe o valor proposto'); return; }
    const discount = parseFloat(pForm.discount_percent) || ((1 - pv / totalDebt) * 100);
    try {
      await createProposal.mutateAsync({
        action: 'create_proposal', tenant_id: tenantId, trail_id: trail!.id, case_id: caseId!,
        user_id: user?.id, modality: pForm.modality, original_value: totalDebt,
        proposed_value: pv, discount_percent: Math.max(0, discount),
        installments: parseInt(pForm.installments) || 1,
        installment_value: pv / (parseInt(pForm.installments) || 1),
        entry_value: parseFloat(pForm.entry_value) || null,
        valid_until: pForm.valid_until || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0],
        sent_via: pForm.sent_via, exceptional_justification: pForm.exceptional_justification || null,
        status: 'sent',
      });
      toast.success('Proposta criada');
      setProposalOpen(false);
    } catch (e: any) { toast.error(e.message); }
  };

  const handleRegisterPromise = async () => {
    const pv = parseFloat(prForm.promised_value);
    if (!pv || !prForm.promised_date) { toast.error('Preencha valor e data'); return; }
    try {
      await registerPromise.mutateAsync({
        action: 'register_promise', tenant_id: tenantId, trail_id: trail!.id, case_id: caseId!,
        user_id: user?.id, ...prForm, promised_value: pv,
      });
      toast.success('Promessa registrada');
      setPromiseOpen(false);
    } catch (e: any) { toast.error(e.message); }
  };

  const handleRegisterObjection = async () => {
    if (!oForm.description) { toast.error('Descreva a objeção'); return; }
    try {
      await registerObj.mutateAsync({
        action: 'register_objection', tenant_id: tenantId, trail_id: trail!.id, user_id: user?.id,
        objection_type: oForm.objection_type, description: oForm.description,
      });
      toast.success('Objeção registrada');
      setObjectionOpen(false);
    } catch (e: any) { toast.error(e.message); }
  };

  const handleBreak = async () => {
    if (!breakReason || !breakTarget) return;
    try {
      await registerBreak.mutateAsync({
        action: 'register_break', tenant_id: tenantId, trail_id: trail!.id,
        entity_type: breakTarget.type, entity_id: breakTarget.id, reason: breakReason, user_id: user?.id,
      });
      toast.success('Quebra registrada');
      setBreakOpen(false);
    } catch (e: any) { toast.error(e.message); }
  };

  const handlePayInstallment = async () => {
    const pv = parseFloat(payForm.paid_value);
    if (!pv) return;
    try {
      await registerPayment.mutateAsync({
        action: 'register_installment_payment', tenant_id: tenantId, trail_id: trail!.id,
        installment_id: paymentInstId, user_id: user?.id, paid_value: pv,
        payment_channel: payForm.payment_channel,
      });
      toast.success('Pagamento registrado');
      setPaymentOpen(false);
    } catch (e: any) { toast.error(e.message); }
  };

  const handleFormalizeFromProposal = async (p: Proposal) => {
    try {
      await formalizeAgreement.mutateAsync({
        action: 'formalize_agreement', tenant_id: tenantId, trail_id: trail!.id,
        case_id: caseId!, proposal_id: p.id, user_id: user?.id,
        modality: p.modality, original_debt_value: p.original_value,
        agreed_total_value: p.proposed_value, discount_applied: p.discount_percent,
        entry_value: p.entry_value, entry_due_date: p.entry_due_date,
        total_installments: p.installments || 1, installment_value: p.installment_value || p.proposed_value,
        first_installment_date: p.first_installment_date, installment_interval_days: p.installment_interval_days || 30,
      });
      toast.success('Acordo formalizado com sucesso');
    } catch (e: any) { toast.error(e.message); }
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate(`/cases/${caseId}`)}><ArrowLeft className="h-4 w-4" /></Button>
          <div className="flex-1">
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold">Negociação — {caseData.debtors?.name || 'Devedor'}</h1>
              <span className={`text-xs px-2 py-1 rounded-full font-medium ${st.color}`}>{st.label}</span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">Caso #{caseId?.slice(0, 8)} · Dívida total: {currency(totalDebt)}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => setProposalOpen(true)} disabled={!trail}><Plus className="h-3.5 w-3.5 mr-1" /> Nova Proposta</Button>
            <Button size="sm" variant="outline" onClick={() => setPromiseOpen(true)} disabled={!trail}><Clock className="h-3.5 w-3.5 mr-1" /> Registrar Promessa</Button>
            <Button size="sm" variant="outline" onClick={() => setObjectionOpen(true)} disabled={!trail}><ShieldAlert className="h-3.5 w-3.5 mr-1" /> Objeção</Button>
          </div>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-4 gap-4">
          <Card><CardContent className="p-4">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Valor Original</p>
            <p className="text-lg font-bold">{currency(totalDebt)}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Melhor Oferta</p>
            <p className="text-lg font-bold text-primary">{bestOffer ? currency(bestOffer) : '—'}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Acordo Ativo</p>
            <p className="text-lg font-bold">{activeAgreement ? activeAgreement.agreement_number : '—'}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-[10px] text-muted-foreground uppercase tracking-wider">Parcelas Pagas</p>
            <p className="text-lg font-bold">{activeAgreement ? `${paidInstallments.length}/${installments.length}` : '—'}</p>
          </CardContent></Card>
        </div>

        {/* Main content */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6">
          <div className="space-y-6">
            <Tabs defaultValue="timeline">
              <TabsList className="flex flex-wrap h-auto gap-1">
                <TabsTrigger value="timeline" className="text-xs">Timeline ({events.length})</TabsTrigger>
                <TabsTrigger value="proposals" className="text-xs">Propostas ({proposals.length})</TabsTrigger>
                <TabsTrigger value="promises" className="text-xs">Promessas ({promises.length})</TabsTrigger>
                <TabsTrigger value="agreement" className="text-xs">Acordo</TabsTrigger>
                <TabsTrigger value="objections" className="text-xs">Objeções ({objections.length})</TabsTrigger>
              </TabsList>

              {/* Timeline */}
              <TabsContent value="timeline">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">Timeline da Negociação</CardTitle></CardHeader>
                  <CardContent>
                    {events.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum evento registrado</p> : (
                      <div className="space-y-3">
                        {events.map(ev => {
                          const Icon = EVENT_ICONS[ev.event_type] || Clock;
                          const isError = ev.event_type.includes('broken') || ev.event_type.includes('refused') || ev.event_type.includes('overdue');
                          const isSuccess = ev.event_type.includes('fulfilled') || ev.event_type.includes('completed') || ev.event_type.includes('accepted') || ev.event_type.includes('granted');
                          return (
                            <div key={ev.id} className={`flex gap-3 p-3 rounded-md border ${isError ? 'border-red-200 bg-red-50' : isSuccess ? 'border-emerald-200 bg-emerald-50' : ''}`}>
                              <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${isError ? 'text-red-600' : isSuccess ? 'text-emerald-600' : 'text-muted-foreground'}`} />
                              <div className="flex-1 min-w-0">
                                <p className="text-sm">{ev.description}</p>
                                <div className="flex items-center gap-2 mt-1">
                                  <span className="text-[10px] text-muted-foreground">{new Date(ev.created_at).toLocaleString('pt-BR')}</span>
                                  <Badge variant="outline" className="text-[9px]">{ev.performer_type === 'human' ? 'Humano' : ev.performer_type === 'ai' ? 'IA' : 'Sistema'}</Badge>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Proposals */}
              <TabsContent value="proposals">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">Propostas</CardTitle></CardHeader>
                  <CardContent>
                    {proposals.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma proposta registrada</p> : (
                      <div className="space-y-3">
                        {proposals.map(p => (
                          <div key={p.id} className="p-4 rounded-md border">
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold">Proposta #{p.proposal_number}</span>
                                <Badge variant="outline" className="text-[10px]">{p.modality === 'upfront' ? 'À vista' : p.modality === 'installment_only' ? 'Parcelado' : 'Entrada + Parcelas'}</Badge>
                                {p.is_exceptional && <Badge className="text-[10px] bg-amber-100 text-amber-800">Excepcional</Badge>}
                                <Badge className={`text-[10px] ${p.status === 'accepted' ? 'bg-emerald-100 text-emerald-800' : p.status === 'refused' ? 'bg-red-100 text-red-800' : p.status === 'expired' ? 'bg-muted text-muted-foreground' : 'bg-blue-100 text-blue-800'}`}>{p.status}</Badge>
                              </div>
                              <span className="text-[10px] text-muted-foreground">{new Date(p.created_at).toLocaleDateString('pt-BR')}</span>
                            </div>
                            <div className="grid grid-cols-4 gap-4 text-xs">
                              <div><span className="text-muted-foreground">Valor:</span> <span className="font-medium">{currency(p.proposed_value)}</span></div>
                              <div><span className="text-muted-foreground">Desconto:</span> <span className="font-medium">{p.discount_percent}%</span></div>
                              <div><span className="text-muted-foreground">Parcelas:</span> <span className="font-medium">{p.installments || 1}x</span></div>
                              <div><span className="text-muted-foreground">Validade:</span> <span className="font-medium">{new Date(p.valid_until).toLocaleDateString('pt-BR')}</span></div>
                            </div>
                            {p.is_exceptional && p.approval_status === 'pending' && (
                              <div className="mt-2 p-2 bg-amber-50 rounded text-xs text-amber-700">⏳ Aguardando aprovação de supervisor</div>
                            )}
                            {p.status === 'sent' && (
                              <div className="mt-2 flex gap-2">
                                <Button size="sm" variant="outline" className="text-xs" onClick={() => handleFormalizeFromProposal(p)}>Aceitar e Formalizar Acordo</Button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Promises */}
              <TabsContent value="promises">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">Promessas de Pagamento</CardTitle></CardHeader>
                  <CardContent>
                    {promises.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma promessa registrada</p> : (
                      <div className="space-y-3">
                        {promises.map(pr => (
                          <div key={pr.id} className={`p-4 rounded-md border ${pr.status === 'active' ? 'border-amber-300 bg-amber-50' : pr.status === 'fulfilled' ? 'border-emerald-200' : pr.status === 'broken' ? 'border-red-200 bg-red-50' : ''}`}>
                            <div className="flex items-center justify-between mb-2">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold">{currency(pr.promised_value)}</span>
                                <Badge className={`text-[10px] ${pr.status === 'active' ? 'bg-amber-100 text-amber-800' : pr.status === 'fulfilled' ? 'bg-emerald-100 text-emerald-800' : pr.status === 'broken' ? 'bg-red-100 text-red-800' : 'bg-muted text-muted-foreground'}`}>{pr.status === 'active' ? 'Ativa' : pr.status === 'fulfilled' ? 'Cumprida' : pr.status === 'broken' ? 'Quebrada' : 'Cancelada'}</Badge>
                              </div>
                              <span className="text-xs text-muted-foreground">Vencimento: {new Date(pr.promised_date).toLocaleDateString('pt-BR')}</span>
                            </div>
                            <div className="text-xs text-muted-foreground">Canal: {pr.payment_channel} · Confirmação: {pr.confirmation_channel}</div>
                            {pr.status === 'active' && (
                              <div className="mt-2 flex gap-2">
                                <Button size="sm" variant="outline" className="text-xs" onClick={() => fulfillPromise.mutate({ action: 'fulfill_promise', tenant_id: tenantId, trail_id: trail!.id, promise_id: pr.id, user_id: user?.id, fulfilled_value: pr.promised_value })}>Marcar como cumprida</Button>
                                <Button size="sm" variant="outline" className="text-xs text-red-600" onClick={() => { setBreakTarget({ type: 'promise', id: pr.id }); setBreakOpen(true); }}>Registrar quebra</Button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Agreement & Installments */}
              <TabsContent value="agreement">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">Acordo e Parcelas</CardTitle></CardHeader>
                  <CardContent>
                    {!activeAgreement ? <p className="text-sm text-muted-foreground">Nenhum acordo ativo</p> : (
                      <div className="space-y-4">
                        <div className="p-4 rounded-md border border-emerald-200 bg-emerald-50">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <FileText className="h-4 w-4 text-emerald-600" />
                              <span className="font-semibold text-sm">{activeAgreement.agreement_number}</span>
                              <Badge className="text-[10px] bg-emerald-100 text-emerald-800">{activeAgreement.status}</Badge>
                            </div>
                            <Button size="sm" variant="outline" className="text-xs text-red-600" onClick={() => { setBreakTarget({ type: 'agreement', id: activeAgreement.id }); setBreakOpen(true); }}>Quebrar acordo</Button>
                          </div>
                          <div className="grid grid-cols-4 gap-4 text-xs">
                            <div><span className="text-muted-foreground">Valor total:</span> <span className="font-medium">{currency(activeAgreement.agreed_total_value)}</span></div>
                            <div><span className="text-muted-foreground">Desconto:</span> <span className="font-medium">{activeAgreement.discount_applied}%</span></div>
                            <div><span className="text-muted-foreground">Parcelas:</span> <span className="font-medium">{paidInstallments.length}/{activeAgreement.total_installments}</span></div>
                            <div><span className="text-muted-foreground">Modalidade:</span> <span className="font-medium">{activeAgreement.modality === 'upfront' ? 'À vista' : activeAgreement.modality === 'installment_only' ? 'Parcelado' : 'Entrada + Parcelas'}</span></div>
                          </div>
                        </div>

                        {/* Installments table */}
                        <div className="border rounded-md overflow-hidden">
                          <table className="w-full text-xs">
                            <thead className="bg-muted/50">
                              <tr>
                                <th className="p-2 text-left">#</th>
                                <th className="p-2 text-left">Valor</th>
                                <th className="p-2 text-left">Vencimento</th>
                                <th className="p-2 text-left">Status</th>
                                <th className="p-2 text-left">Pagamento</th>
                                <th className="p-2 text-right">Ação</th>
                              </tr>
                            </thead>
                            <tbody>
                              {installments.map(inst => {
                                const isOverdue = inst.status === 'overdue' || (inst.status === 'open' && new Date(inst.due_date) < new Date());
                                return (
                                  <tr key={inst.id} className={`border-t ${isOverdue ? 'bg-red-50' : inst.status === 'paid' ? 'bg-emerald-50' : ''}`}>
                                    <td className="p-2 font-medium">{inst.installment_number}</td>
                                    <td className="p-2">{currency(inst.value)}</td>
                                    <td className="p-2">{new Date(inst.due_date).toLocaleDateString('pt-BR')}</td>
                                    <td className="p-2">
                                      <Badge className={`text-[9px] ${inst.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : isOverdue ? 'bg-red-100 text-red-800' : 'bg-blue-100 text-blue-800'}`}>
                                        {inst.status === 'paid' ? 'Pago' : isOverdue ? 'Atrasado' : 'Em aberto'}
                                      </Badge>
                                    </td>
                                    <td className="p-2">{inst.paid_at ? new Date(inst.paid_at).toLocaleDateString('pt-BR') : '—'}</td>
                                    <td className="p-2 text-right">
                                      {inst.status !== 'paid' && (
                                        <Button size="sm" variant="ghost" className="text-xs h-6" onClick={() => { setPaymentInstId(inst.id); setPayForm({ paid_value: String(inst.value), payment_channel: 'boleto' }); setPaymentOpen(true); }}>Registrar</Button>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {agreements.filter(a => a.status !== 'active').length > 0 && (
                      <div className="mt-4">
                        <h4 className="text-xs font-medium text-muted-foreground mb-2">Acordos anteriores</h4>
                        {agreements.filter(a => a.status !== 'active').map(ag => (
                          <div key={ag.id} className="p-3 rounded-md border mb-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-medium">{ag.agreement_number}</span>
                              <Badge className={`text-[9px] ${ag.status === 'completed' ? 'bg-emerald-100 text-emerald-800' : ag.status === 'broken' ? 'bg-red-100 text-red-800' : 'bg-muted text-muted-foreground'}`}>{ag.status}</Badge>
                            </div>
                            <p className="text-xs text-muted-foreground">{currency(ag.agreed_total_value)} · {ag.total_installments}x</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {/* Objections */}
              <TabsContent value="objections">
                <Card>
                  <CardHeader className="pb-2"><CardTitle className="text-sm">Objeções</CardTitle></CardHeader>
                  <CardContent>
                    {objections.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma objeção registrada</p> : (
                      <div className="space-y-2">
                        {objections.map(ob => (
                          <div key={ob.id} className="p-3 rounded-md border">
                            <div className="flex items-center gap-2 mb-1">
                              <Badge variant="outline" className="text-[10px]">{ob.objection_type}</Badge>
                              <Badge className={`text-[9px] ${ob.resolved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{ob.resolved ? 'Resolvida' : 'Pendente'}</Badge>
                            </div>
                            <p className="text-sm">{ob.description}</p>
                            {ob.response_given && <p className="text-xs text-muted-foreground mt-1">Resposta: {ob.response_given}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </div>

          {/* Sidebar */}
          <div className="space-y-4">
            <Card>
              <CardContent className="p-4">
                <h3 className="text-xs font-semibold mb-3 uppercase tracking-wider text-muted-foreground">Status da Trilha</h3>
                <div className={`text-center p-3 rounded-md ${st.color}`}>
                  <p className="font-semibold text-sm">{st.label}</p>
                </div>
                {trail && <p className="text-[10px] text-muted-foreground mt-2">Última atividade: {new Date(trail.last_activity_at).toLocaleString('pt-BR')}</p>}
              </CardContent>
            </Card>

            {promises.find(p => p.status === 'active') && (
              <Card className="border-amber-300">
                <CardContent className="p-4">
                  <h3 className="text-xs font-semibold mb-2 text-amber-700">Promessa Ativa</h3>
                  {(() => { const ap = promises.find(p => p.status === 'active')!; const days = Math.ceil((new Date(ap.promised_date).getTime() - Date.now()) / 86400000); return (
                    <div>
                      <p className="text-lg font-bold">{currency(ap.promised_value)}</p>
                      <p className="text-xs text-muted-foreground">Vencimento: {new Date(ap.promised_date).toLocaleDateString('pt-BR')}</p>
                      <p className={`text-xs font-medium mt-1 ${days <= 0 ? 'text-red-600' : days <= 2 ? 'text-amber-600' : 'text-emerald-600'}`}>{days <= 0 ? 'VENCIDA' : `${days} dias restantes`}</p>
                    </div>
                  ); })()}
                </CardContent>
              </Card>
            )}

            {activeAgreement && installments.length > 0 && (() => {
              const next = installments.find(i => i.status === 'open' || i.status === 'overdue');
              if (!next) return null;
              const days = Math.ceil((new Date(next.due_date).getTime() - Date.now()) / 86400000);
              return (
                <Card className={days <= 0 ? 'border-red-300' : ''}>
                  <CardContent className="p-4">
                    <h3 className="text-xs font-semibold mb-2">Próxima Parcela</h3>
                    <p className="text-sm font-bold">#{next.installment_number} — {currency(next.value)}</p>
                    <p className="text-xs text-muted-foreground">{new Date(next.due_date).toLocaleDateString('pt-BR')}</p>
                    <p className={`text-xs font-medium mt-1 ${days <= 0 ? 'text-red-600' : days <= 3 ? 'text-amber-600' : ''}`}>{days <= 0 ? `${Math.abs(days)} dias em atraso` : `${days} dias`}</p>
                  </CardContent>
                </Card>
              );
            })()}
          </div>
        </div>
      </div>

      {/* New Proposal Dialog */}
      <Dialog open={proposalOpen} onOpenChange={setProposalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Nova Proposta</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <label className="text-xs font-medium">Modalidade</label>
              <Select value={pForm.modality} onValueChange={v => setPForm(f => ({ ...f, modality: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="upfront">À vista</SelectItem>
                  <SelectItem value="installment_only">Parcelamento</SelectItem>
                  <SelectItem value="entry_plus_installments">Entrada + Parcelas</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Valor proposto (R$)</label>
                <Input type="number" step="0.01" value={pForm.proposed_value} onChange={e => setPForm(f => ({ ...f, proposed_value: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-medium">Desconto (%)</label>
                <Input type="number" step="0.01" value={pForm.discount_percent || (pForm.proposed_value ? String(Math.max(0, (1 - parseFloat(pForm.proposed_value) / totalDebt) * 100).toFixed(2)) : '')} onChange={e => setPForm(f => ({ ...f, discount_percent: e.target.value }))} />
              </div>
            </div>
            {pForm.modality !== 'upfront' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium">Parcelas</label>
                  <Input type="number" min="1" value={pForm.installments} onChange={e => setPForm(f => ({ ...f, installments: e.target.value }))} />
                </div>
                {pForm.modality === 'entry_plus_installments' && (
                  <div>
                    <label className="text-xs font-medium">Entrada (R$)</label>
                    <Input type="number" step="0.01" value={pForm.entry_value} onChange={e => setPForm(f => ({ ...f, entry_value: e.target.value }))} />
                  </div>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium">Validade</label>
                <Input type="date" value={pForm.valid_until} onChange={e => setPForm(f => ({ ...f, valid_until: e.target.value }))} />
              </div>
              <div>
                <label className="text-xs font-medium">Canal de envio</label>
                <Select value={pForm.sent_via} onValueChange={v => setPForm(f => ({ ...f, sent_via: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="email">E-mail</SelectItem>
                    <SelectItem value="phone">Telefone</SelectItem>
                    <SelectItem value="in_person">Presencial</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium">Justificativa (se excepcional)</label>
              <Textarea value={pForm.exceptional_justification} onChange={e => setPForm(f => ({ ...f, exceptional_justification: e.target.value }))} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProposalOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreateProposal} disabled={createProposal.isPending}>{createProposal.isPending ? 'Salvando...' : 'Criar Proposta'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Register Promise Dialog */}
      <Dialog open={promiseOpen} onOpenChange={setPromiseOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar Promessa de Pagamento</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="p-2 bg-amber-50 rounded text-xs text-amber-700">⚠️ Esta promessa gerará alertas automáticos em 48h, 24h e no dia do vencimento.</div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium">Valor prometido (R$)</label><Input type="number" step="0.01" value={prForm.promised_value} onChange={e => setPrForm(f => ({ ...f, promised_value: e.target.value }))} /></div>
              <div><label className="text-xs font-medium">Data da promessa</label><Input type="date" value={prForm.promised_date} onChange={e => setPrForm(f => ({ ...f, promised_date: e.target.value }))} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs font-medium">Canal de pagamento</label>
                <Select value={prForm.payment_channel} onValueChange={v => setPrForm(f => ({ ...f, payment_channel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="boleto">Boleto</SelectItem>
                    <SelectItem value="pix">PIX</SelectItem>
                    <SelectItem value="bank_transfer">Transferência</SelectItem>
                    <SelectItem value="card">Cartão</SelectItem>
                    <SelectItem value="cash">Dinheiro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div><label className="text-xs font-medium">Canal de confirmação</label>
                <Select value={prForm.confirmation_channel} onValueChange={v => setPrForm(f => ({ ...f, confirmation_channel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="email">E-mail</SelectItem>
                    <SelectItem value="phone">Telefone</SelectItem>
                    <SelectItem value="in_person">Presencial</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div><label className="text-xs font-medium">Transcrição/resumo da confirmação</label><Textarea value={prForm.confirmation_transcript} onChange={e => setPrForm(f => ({ ...f, confirmation_transcript: e.target.value }))} rows={2} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPromiseOpen(false)}>Cancelar</Button>
            <Button onClick={handleRegisterPromise} disabled={registerPromise.isPending}>{registerPromise.isPending ? 'Salvando...' : 'Registrar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Register Objection Dialog */}
      <Dialog open={objectionOpen} onOpenChange={setObjectionOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar Objeção</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><label className="text-xs font-medium">Tipo</label>
              <Select value={oForm.objection_type} onValueChange={v => setOForm(f => ({ ...f, objection_type: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="value_disputed">Valor contestado</SelectItem>
                  <SelectItem value="debt_denied">Nega a dívida</SelectItem>
                  <SelectItem value="cant_pay_now">Não pode pagar agora</SelectItem>
                  <SelectItem value="requests_proof">Solicita comprovação</SelectItem>
                  <SelectItem value="legal_threat">Ameaça jurídica</SelectItem>
                  <SelectItem value="personal_hardship">Dificuldade pessoal</SelectItem>
                  <SelectItem value="other">Outro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div><label className="text-xs font-medium">Descrição</label><Textarea value={oForm.description} onChange={e => setOForm(f => ({ ...f, description: e.target.value }))} rows={3} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setObjectionOpen(false)}>Cancelar</Button>
            <Button onClick={handleRegisterObjection} disabled={registerObj.isPending}>{registerObj.isPending ? 'Salvando...' : 'Registrar'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Break Dialog */}
      <Dialog open={breakOpen} onOpenChange={setBreakOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar Quebra</DialogTitle></DialogHeader>
          <div className="p-2 bg-red-50 rounded text-xs text-red-700 mb-3">⚠️ Esta ação reativará automaticamente o fluxo de cobrança para este caso.</div>
          <div><label className="text-xs font-medium">Motivo (obrigatório)</label>
            <Select value={breakReason} onValueChange={setBreakReason}>
              <SelectTrigger><SelectValue placeholder="Selecione o motivo" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Não pagou no prazo">Não pagou no prazo</SelectItem>
                <SelectItem value="Devolveu boleto">Devolveu boleto</SelectItem>
                <SelectItem value="Voltou a contestar">Voltou a contestar</SelectItem>
                <SelectItem value="Pediu renegociação">Pediu renegociação</SelectItem>
                <SelectItem value="Sem contato após vencimento">Sem contato após vencimento</SelectItem>
                <SelectItem value="Outro">Outro</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBreakOpen(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={handleBreak} disabled={!breakReason || registerBreak.isPending}>{registerBreak.isPending ? 'Processando...' : 'Confirmar Quebra'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payment Dialog */}
      <Dialog open={paymentOpen} onOpenChange={setPaymentOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Registrar Pagamento</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><label className="text-xs font-medium">Valor pago (R$)</label><Input type="number" step="0.01" value={payForm.paid_value} onChange={e => setPayForm(f => ({ ...f, paid_value: e.target.value }))} /></div>
            <div><label className="text-xs font-medium">Canal</label>
              <Select value={payForm.payment_channel} onValueChange={v => setPayForm(f => ({ ...f, payment_channel: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="boleto">Boleto</SelectItem>
                  <SelectItem value="pix">PIX</SelectItem>
                  <SelectItem value="bank_transfer">Transferência</SelectItem>
                  <SelectItem value="card">Cartão</SelectItem>
                  <SelectItem value="cash">Dinheiro</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaymentOpen(false)}>Cancelar</Button>
            <Button onClick={handlePayInstallment} disabled={registerPayment.isPending}>{registerPayment.isPending ? 'Salvando...' : 'Registrar Pagamento'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
