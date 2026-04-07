import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrency } from '@/lib/case-pipeline';
import { useBoletoMutation, BOLETO_STATUS_CONFIG, CONTEXT_LABELS } from '@/hooks/useBoletos';
import type { CaseBoleto } from '@/hooks/useCaseData';
import { toast } from 'sonner';
import { Plus, CheckCircle, XCircle, RefreshCw, ChevronDown, ChevronUp, Calendar, AlertTriangle, Send } from 'lucide-react';

interface Props {
  caseId: string;
  tenantId: string;
  boletos: CaseBoleto[];
  isLoading: boolean;
}

export function CaseBoletos({ caseId, tenantId, boletos, isLoading }: Props) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showPayment, setShowPayment] = useState<string | null>(null);
  const [showCancel, setShowCancel] = useState<string | null>(null);
  const mutation = useBoletoMutation();

  const totalEmitted = boletos.filter(b => !['cancelled', 'replaced'].includes(b.status)).reduce((s, b) => s + b.value, 0);
  const totalPaid = boletos.filter(b => ['paid', 'partially_paid'].includes(b.status)).reduce((s, b) => s + (b.paid_value || 0), 0);
  const totalOverdue = boletos.filter(b => b.status === 'overdue').reduce((s, b) => s + b.value, 0);
  const totalOpen = totalEmitted - totalPaid;

  const statusCounts = boletos.reduce((acc, b) => { acc[b.status] = (acc[b.status] || 0) + 1; return acc; }, {} as Record<string, number>);

  if (isLoading) {
    return <Card><CardContent className="py-8"><p className="text-sm text-muted-foreground text-center">Carregando boletos...</p></CardContent></Card>;
  }

  return (
    <div className="space-y-4">
      {/* Financial Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card><CardContent className="pt-4 pb-3">
          <p className="text-[10px] text-muted-foreground uppercase">Emitido</p>
          <p className="text-lg font-bold">{formatCurrency(totalEmitted)}</p>
        </CardContent></Card>
        <Card><CardContent className="pt-4 pb-3">
          <p className="text-[10px] text-muted-foreground uppercase">Pago</p>
          <p className="text-lg font-bold text-emerald-600">{formatCurrency(totalPaid)}</p>
        </CardContent></Card>
        <Card><CardContent className="pt-4 pb-3">
          <p className="text-[10px] text-muted-foreground uppercase">Em aberto</p>
          <p className="text-lg font-bold">{formatCurrency(totalOpen)}</p>
        </CardContent></Card>
        <Card><CardContent className="pt-4 pb-3">
          <p className="text-[10px] text-muted-foreground uppercase">Vencido</p>
          <p className="text-lg font-bold text-red-600">{formatCurrency(totalOverdue)}</p>
        </CardContent></Card>
      </div>

      {/* Status badges */}
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(statusCounts).map(([status, count]) => {
          const cfg = BOLETO_STATUS_CONFIG[status] || { label: status, color: 'bg-muted text-muted-foreground' };
          return <Badge key={status} variant="secondary" className={`text-[10px] ${cfg.color}`}>{cfg.label} ({count})</Badge>;
        })}
      </div>

      <Button size="sm" onClick={() => setShowCreate(true)}><Plus className="h-3 w-3 mr-1" /> Emitir boleto</Button>

      {/* Boleto list */}
      {boletos.length === 0 ? (
        <Card><CardContent className="py-8"><p className="text-sm text-muted-foreground text-center">Nenhum boleto vinculado a este caso</p></CardContent></Card>
      ) : (
        <div className="space-y-2">
          {boletos.map(b => {
            const cfg = BOLETO_STATUS_CONFIG[b.status] || { label: b.status, color: '' };
            const isExpanded = expandedId === b.id;
            const daysUntilDue = Math.ceil((new Date(b.due_date).getTime() - Date.now()) / 86400000);

            return (
              <Card key={b.id} className={b.status === 'overdue' ? 'border-destructive/50' : ''}>
                <CardContent className="p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-mono font-semibold">{b.boleto_number || '—'}</span>
                        <Badge className={`text-[10px] ${cfg.color}`}>{cfg.label}</Badge>
                        {b.context_type && <span className="text-[10px] text-muted-foreground">{CONTEXT_LABELS[b.context_type] || b.context_type}</span>}
                      </div>
                      <div className="flex items-center gap-4 mt-1.5">
                        <span className="text-sm font-semibold">{formatCurrency(b.value)}</span>
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          Venc: {new Date(b.due_date).toLocaleDateString('pt-BR')}
                          {b.status === 'overdue' && b.overdue_days != null && <span className="text-destructive font-medium ml-1">({b.overdue_days}d atraso)</span>}
                          {!['paid', 'cancelled', 'replaced', 'overdue'].includes(b.status) && daysUntilDue >= 0 && daysUntilDue <= 3 && <span className="text-amber-600 font-medium ml-1">({daysUntilDue}d)</span>}
                        </span>
                      </div>
                      {b.paid_at && <p className="text-xs text-emerald-600 mt-0.5">Pago: {formatCurrency(b.paid_value || 0)} em {new Date(b.paid_at).toLocaleDateString('pt-BR')}</p>}
                      {b.cancellation_reason && <p className="text-xs text-muted-foreground mt-0.5">Motivo: {b.cancellation_reason}</p>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {b.status === 'draft' && (
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => mutation.mutate({ action: 'issue_boleto', boleto_id: b.id, performed_by: null }, { onSuccess: () => toast.success('Boleto emitido'), onError: (e: any) => toast.error(e.message) })}>
                          <Send className="h-3 w-3 mr-1" /> Emitir
                        </Button>
                      )}
                      {['issued', 'reissued'].includes(b.status) && (
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => mutation.mutate({ action: 'send_boleto', boleto_id: b.id, sent_via: 'email', performed_by: null }, { onSuccess: () => toast.success('Boleto enviado'), onError: (e: any) => toast.error(e.message) })}>
                          <Send className="h-3 w-3 mr-1" /> Enviar
                        </Button>
                      )}
                      {['issued', 'sent', 'viewed', 'overdue'].includes(b.status) && (
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowPayment(b.id)}>
                          <CheckCircle className="h-3 w-3 mr-1" /> Pagar
                        </Button>
                      )}
                      {b.status === 'overdue' && (
                        <Button size="sm" variant="ghost" className="h-7 text-xs text-destructive" onClick={() => mutation.mutate({ action: 'reissue_boleto', boleto_id: b.id, performed_by: null }, { onSuccess: () => toast.success('Boleto reemitido'), onError: (e: any) => toast.error(e.message) })}>
                          <RefreshCw className="h-3 w-3 mr-1" /> Reemitir
                        </Button>
                      )}
                      {!['paid', 'cancelled', 'replaced'].includes(b.status) && (
                        <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowCancel(b.id)}><XCircle className="h-3 w-3" /></Button>
                      )}
                      <Button size="sm" variant="ghost" className="h-7" onClick={() => setExpandedId(isExpanded ? null : b.id)}>
                        {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                      </Button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t space-y-2 text-xs">
                      <div className="grid grid-cols-2 gap-2">
                        <div><span className="text-muted-foreground">Valor original:</span> {formatCurrency(b.original_value)}</div>
                        <div><span className="text-muted-foreground">Juros:</span> {formatCurrency(b.interest_value)}</div>
                        <div><span className="text-muted-foreground">Multa:</span> {formatCurrency(b.fine_value)}</div>
                        <div><span className="text-muted-foreground">Desconto:</span> {formatCurrency(b.discount_value)}</div>
                      </div>
                      {b.barcode && <div><span className="text-muted-foreground">Cód. barras:</span> <span className="font-mono">{b.barcode}</span></div>}
                      {b.digitable_line && <div><span className="text-muted-foreground">Linha digitável:</span> <span className="font-mono text-[10px]">{b.digitable_line}</span></div>}
                      {b.pix_key && <div><span className="text-muted-foreground">Chave PIX:</span> {b.pix_key}</div>}
                      {b.sent_at && <div><span className="text-muted-foreground">Enviado:</span> {new Date(b.sent_at).toLocaleDateString('pt-BR')} via {b.sent_via}</div>}
                      {b.replaces && <div className="text-muted-foreground">↑ Substitui boleto anterior</div>}
                      {b.replaced_by && <div className="text-muted-foreground">↓ Substituído por novo boleto</div>}
                      {b.collection_reentry_triggered && (
                        <div className="flex items-center gap-1 text-destructive"><AlertTriangle className="h-3 w-3" /> Reentrada de cobrança acionada</div>
                      )}
                      <div className="text-muted-foreground">Integração: {b.integration_status}</div>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Dialog */}
      <CreateBoletoDialog open={showCreate} onOpenChange={setShowCreate} caseId={caseId} tenantId={tenantId} />

      {/* Payment Dialog */}
      {showPayment && (() => {
        const b = boletos.find(x => x.id === showPayment);
        return b ? <PaymentDialog boleto={b} onClose={() => setShowPayment(null)} /> : null;
      })()}

      {/* Cancel Dialog */}
      {showCancel && <CancelDialog boletoId={showCancel} onClose={() => setShowCancel(null)} />}
    </div>
  );
}

function CreateBoletoDialog({ open, onOpenChange, caseId, tenantId }: { open: boolean; onOpenChange: (v: boolean) => void; caseId: string; tenantId: string }) {
  const [contextType, setContextType] = useState('debt_direct');
  const [value, setValue] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [debtId, setDebtId] = useState('');
  const mutation = useBoletoMutation();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Emitir Boleto</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div>
            <Label>Contexto operacional</Label>
            <Select value={contextType} onValueChange={setContextType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="debt_direct">Cobrança direta</SelectItem>
                <SelectItem value="agreement_installment">Parcela de acordo</SelectItem>
                <SelectItem value="agreement_entry">Entrada de acordo</SelectItem>
                <SelectItem value="payment_promise">Promessa de pagamento</SelectItem>
                <SelectItem value="upfront_proposal">Proposta à vista</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {contextType === 'debt_direct' && (
            <div>
              <Label>ID da dívida</Label>
              <Input value={debtId} onChange={e => setDebtId(e.target.value)} placeholder="UUID da dívida" />
            </div>
          )}
          <div>
            <Label>Valor (R$)</Label>
            <Input type="number" step="0.01" value={value} onChange={e => setValue(e.target.value)} placeholder="0.00" />
          </div>
          <div>
            <Label>Vencimento</Label>
            <Input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button disabled={mutation.isPending} onClick={() => {
            if (!value || !dueDate) { toast.error('Preencha valor e vencimento'); return; }
            mutation.mutate({
              action: 'create_boleto', case_id: caseId, debtor_id: '', context_type: contextType,
              tenant_id: tenantId, value: parseFloat(value), original_value: parseFloat(value),
              due_date: dueDate, issued_by: null,
              ...(contextType === 'debt_direct' && debtId ? { debt_id: debtId } : {}),
            }, {
              onSuccess: () => { toast.success('Boleto criado'); onOpenChange(false); setValue(''); setDueDate(''); },
              onError: (e: any) => toast.error(e.message),
            });
          }}>
            {mutation.isPending ? 'Criando...' : 'Emitir boleto'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentDialog({ boleto, onClose }: { boleto: CaseBoleto; onClose: () => void }) {
  const [paidValue, setPaidValue] = useState(String(boleto.value));
  const [paidAt, setPaidAt] = useState(new Date().toISOString().split('T')[0]);
  const [paidChannel, setPaidChannel] = useState('pix');
  const mutation = useBoletoMutation();

  return (
    <Dialog open onOpenChange={() => onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Confirmar Pagamento</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Boleto: {boleto.boleto_number} — {formatCurrency(boleto.value)}</p>
          {parseFloat(paidValue) < boleto.value && (
            <div className="p-2 bg-amber-50 border border-amber-200 rounded text-xs text-amber-800">
              Pagamento parcial — saldo de {formatCurrency(boleto.value - parseFloat(paidValue))} ficará em aberto
            </div>
          )}
          <div><Label>Valor pago (R$)</Label><Input type="number" step="0.01" value={paidValue} onChange={e => setPaidValue(e.target.value)} /></div>
          <div><Label>Data do pagamento</Label><Input type="date" value={paidAt} onChange={e => setPaidAt(e.target.value)} /></div>
          <div>
            <Label>Canal</Label>
            <Select value={paidChannel} onValueChange={setPaidChannel}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="boleto">Boleto</SelectItem>
                <SelectItem value="pix">PIX</SelectItem>
                <SelectItem value="bank_transfer">Transferência</SelectItem>
                <SelectItem value="cash">Dinheiro</SelectItem>
                <SelectItem value="card">Cartão</SelectItem>
                <SelectItem value="other">Outro</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button disabled={mutation.isPending} onClick={() => {
            mutation.mutate({
              action: 'confirm_payment', boleto_id: boleto.id,
              paid_value: parseFloat(paidValue), paid_at: paidAt, paid_channel: paidChannel, performed_by: null,
            }, { onSuccess: () => { toast.success('Pagamento confirmado'); onClose(); }, onError: (e: any) => toast.error(e.message) });
          }}>
            {mutation.isPending ? 'Confirmando...' : 'Confirmar pagamento'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CancelDialog({ boletoId, onClose }: { boletoId: string; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const mutation = useBoletoMutation();

  return (
    <Dialog open onOpenChange={() => onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Cancelar Boleto</DialogTitle></DialogHeader>
        <div className="space-y-4">
          <div><Label>Motivo do cancelamento *</Label><Textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="Informe o motivo..." /></div>
          <p className="text-xs text-muted-foreground">Esta ação não pode ser desfeita.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Voltar</Button>
          <Button variant="destructive" disabled={mutation.isPending} onClick={() => {
            if (!reason) { toast.error('Motivo é obrigatório'); return; }
            mutation.mutate({ action: 'cancel_boleto', boleto_id: boletoId, cancellation_reason: reason, performed_by: null }, {
              onSuccess: () => { toast.success('Boleto cancelado'); onClose(); }, onError: (e: any) => toast.error(e.message),
            });
          }}>
            {mutation.isPending ? 'Cancelando...' : 'Confirmar cancelamento'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
