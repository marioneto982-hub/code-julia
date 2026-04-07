import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Check, X, AlertTriangle, Clock, Search, Shield, Eye, MessageSquare, ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import {
  useApprovalRequests,
  useApprovalEvents,
  useApprovalMutation,
  APPROVAL_STATUS_CONFIG,
  RISK_CONFIG,
  PRIORITY_CONFIG,
  APPROVAL_TYPES,
  getHoursRemaining,
  getApprovalTypeName,
  type ApprovalRequest,
} from "@/hooks/useApprovals";

function MetricCard({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <Card className="cursor-pointer hover:shadow-md transition-shadow">
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`text-2xl font-bold mt-1 ${color || ''}`}>{value}</p>
      </CardContent>
    </Card>
  );
}

function DeadlineBadge({ deadlineAt }: { deadlineAt: string }) {
  const hours = getHoursRemaining(deadlineAt);
  const color = hours > 24 ? 'bg-emerald-100 text-emerald-800' : hours > 12 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800';
  return (
    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${color}`}>
      {hours > 0 ? `${hours}h restantes` : 'Expirado'}
    </span>
  );
}

function ApprovalCard({ approval, onOpenDetail }: { approval: ApprovalRequest; onOpenDetail: (a: ApprovalRequest) => void }) {
  const sc = APPROVAL_STATUS_CONFIG[approval.status] || APPROVAL_STATUS_CONFIG.pending;
  const rc = RISK_CONFIG[approval.risk_level] || RISK_CONFIG.medium;
  const pc = PRIORITY_CONFIG[approval.priority] || PRIORITY_CONFIG.medium;
  const typeName = getApprovalTypeName(approval.approval_type);
  const caseSnap = approval.case_snapshot as any || {};

  return (
    <Card className={`transition-shadow hover:shadow-md ${approval.status === 'pending' ? 'border-amber-200' : ''}`}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2 flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-mono text-muted-foreground">{approval.approval_number}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium border ${sc.color}`}>{sc.label}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${rc.color}`}>{rc.label}</span>
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${pc.color}`}>{pc.label}</span>
            </div>
            <h3 className="font-semibold text-sm">{typeName}</h3>
            {caseSnap.debtor_name && (
              <p className="text-xs text-muted-foreground">Devedor: {caseSnap.debtor_name}</p>
            )}
            {approval.status === 'pending' && <DeadlineBadge deadlineAt={approval.deadline_at} />}
            <p className="text-[10px] text-muted-foreground">
              Solicitado em {new Date(approval.requested_at).toLocaleString('pt-BR')}
            </p>
          </div>
          <div className="flex gap-2 shrink-0">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => onOpenDetail(approval)}>
              <Eye className="h-3.5 w-3.5" /> Abrir
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ApprovalDetailModal({ approval, open, onClose }: { approval: ApprovalRequest | null; open: boolean; onClose: () => void }) {
  const { data: events, isLoading: eventsLoading } = useApprovalEvents(approval?.id);
  const mutation = useApprovalMutation();
  const [decision, setDecision] = useState<string>('');
  const [justification, setJustification] = useState('');
  const [adjustInstructions, setAdjustInstructions] = useState('');

  if (!approval) return null;

  const sc = APPROVAL_STATUS_CONFIG[approval.status] || APPROVAL_STATUS_CONFIG.pending;
  const rc = RISK_CONFIG[approval.risk_level] || RISK_CONFIG.medium;
  const typeName = getApprovalTypeName(approval.approval_type);
  const caseSnap = approval.case_snapshot as any || {};
  const policyComp = approval.policy_comparison as any || {};
  const actionPayload = approval.action_payload as any || {};
  const canDecide = ['pending', 'resubmitted'].includes(approval.status);
  const canResubmit = approval.status === 'adjustment_requested';
  const canCancel = ['pending', 'adjustment_requested', 'resubmitted'].includes(approval.status);

  const handleDecide = async () => {
    if (!decision) return;
    if (justification.trim().length < 20) {
      toast.error('Justificativa deve ter no mínimo 20 caracteres');
      return;
    }
    try {
      await mutation.mutateAsync({
        action: 'decide',
        approval_id: approval.id,
        decision,
        justification,
        ...(decision === 'adjustment_requested' ? { adjustment_instructions: adjustInstructions } : {}),
      });
      toast.success(decision === 'approved' ? 'Aprovação registrada' : decision === 'refused' ? 'Reprovação registrada' : 'Solicitação de ajuste enviada');
      setDecision('');
      setJustification('');
      onClose();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleResubmit = async () => {
    try {
      await mutation.mutateAsync({ action: 'resubmit', approval_id: approval.id, notes: justification });
      toast.success('Resubmetida com sucesso');
      onClose();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const handleCancel = async () => {
    try {
      await mutation.mutateAsync({ action: 'cancel', approval_id: approval.id, reason: justification || 'Cancelada pelo solicitante' });
      toast.success('Aprovação cancelada');
      onClose();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={() => onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            <span>{approval.approval_number}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full border ${sc.color}`}>{sc.label}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          {/* Left - Context */}
          <div className="lg:col-span-3 space-y-4">
            {/* Identification */}
            <Card>
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="outline">{typeName}</Badge>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-medium ${rc.color}`}>{rc.label}</span>
                  {approval.status === 'pending' && <DeadlineBadge deadlineAt={approval.deadline_at} />}
                </div>
                <p className="text-xs text-muted-foreground">
                  Solicitado em {new Date(approval.requested_at).toLocaleString('pt-BR')}
                </p>
                {approval.min_authority_level && (
                  <p className="text-xs">Alçada mínima: <strong>{approval.min_authority_level}</strong></p>
                )}
              </CardContent>
            </Card>

            {/* Policy Comparison */}
            {Object.keys(policyComp).length > 0 && (
              <Card>
                <CardContent className="p-4">
                  <h4 className="text-sm font-semibold mb-2 flex items-center gap-2"><Shield className="h-4 w-4" /> Política vs Exceção</h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b">
                          <th className="text-left py-1.5 px-2 text-muted-foreground">Parâmetro</th>
                          <th className="text-left py-1.5 px-2 text-muted-foreground">Política</th>
                          <th className="text-left py-1.5 px-2 text-muted-foreground">Solicitado</th>
                          <th className="text-left py-1.5 px-2 text-muted-foreground">Desvio</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(policyComp).map(([key, val]: [string, any]) => (
                          <tr key={key} className={`border-b ${val.deviation ? 'bg-red-50' : ''}`}>
                            <td className="py-1.5 px-2 font-medium">{val.label || key}</td>
                            <td className="py-1.5 px-2">{val.policy ?? '-'}</td>
                            <td className="py-1.5 px-2">{val.requested ?? '-'}</td>
                            <td className="py-1.5 px-2 text-red-600 font-medium">{val.deviation || '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Case snapshot */}
            {Object.keys(caseSnap).length > 0 && (
              <Card>
                <CardContent className="p-4">
                  <h4 className="text-sm font-semibold mb-2">Contexto do Caso</h4>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {caseSnap.debtor_name && <div><span className="text-muted-foreground">Devedor:</span> {caseSnap.debtor_name}</div>}
                    {caseSnap.total_debt && <div><span className="text-muted-foreground">Valor:</span> R$ {Number(caseSnap.total_debt).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</div>}
                    {caseSnap.stage && <div><span className="text-muted-foreground">Estágio:</span> {caseSnap.stage}</div>}
                    {caseSnap.portfolio_name && <div><span className="text-muted-foreground">Carteira:</span> {caseSnap.portfolio_name}</div>}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Action payload */}
            {Object.keys(actionPayload).length > 0 && (
              <Card>
                <CardContent className="p-4">
                  <h4 className="text-sm font-semibold mb-2">Ação Solicitada</h4>
                  <div className="text-xs space-y-1">
                    {actionPayload.description && <p>{actionPayload.description}</p>}
                    {Object.entries(actionPayload).filter(([k]) => k !== 'description').map(([key, val]) => (
                      <div key={key} className="flex gap-2">
                        <span className="text-muted-foreground capitalize">{key.replace(/_/g, ' ')}:</span>
                        <span>{typeof val === 'object' ? JSON.stringify(val) : String(val)}</span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Adjustment history */}
            {approval.adjustment_instructions && (
              <Card className="border-purple-200">
                <CardContent className="p-4">
                  <h4 className="text-sm font-semibold mb-1 text-purple-700">Instruções de Ajuste</h4>
                  <p className="text-xs">{approval.adjustment_instructions}</p>
                  {approval.resubmission_notes && (
                    <div className="mt-2 pt-2 border-t">
                      <p className="text-xs font-medium text-blue-700">Nota de resubmissão:</p>
                      <p className="text-xs">{approval.resubmission_notes}</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right - Decision & History */}
          <div className="lg:col-span-2 space-y-4">
            {/* Decision form */}
            {canDecide && (
              <Card className="border-primary/20">
                <CardContent className="p-4 space-y-3">
                  <h4 className="text-sm font-semibold">Decisão</h4>
                  <Select value={decision} onValueChange={setDecision}>
                    <SelectTrigger><SelectValue placeholder="Selecionar decisão" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="approved">✅ Aprovar</SelectItem>
                      <SelectItem value="refused">❌ Reprovar</SelectItem>
                      <SelectItem value="adjustment_requested">🔄 Solicitar ajuste</SelectItem>
                    </SelectContent>
                  </Select>
                  <Textarea
                    placeholder="Justificativa obrigatória (mín. 20 caracteres)"
                    value={justification}
                    onChange={e => setJustification(e.target.value)}
                    rows={3}
                  />
                  {decision === 'adjustment_requested' && (
                    <Textarea
                      placeholder="Instruções de ajuste para o operador"
                      value={adjustInstructions}
                      onChange={e => setAdjustInstructions(e.target.value)}
                      rows={2}
                    />
                  )}
                  <Button
                    onClick={handleDecide}
                    disabled={!decision || justification.trim().length < 20 || mutation.isPending}
                    className="w-full"
                    variant={decision === 'approved' ? 'default' : decision === 'refused' ? 'destructive' : 'secondary'}
                  >
                    {mutation.isPending ? 'Processando...' : 'Confirmar decisão'}
                  </Button>
                </CardContent>
              </Card>
            )}

            {canResubmit && (
              <Card className="border-blue-200">
                <CardContent className="p-4 space-y-3">
                  <h4 className="text-sm font-semibold text-blue-700">Resubmeter</h4>
                  <Textarea
                    placeholder="Notas sobre os ajustes realizados"
                    value={justification}
                    onChange={e => setJustification(e.target.value)}
                    rows={3}
                  />
                  <Button onClick={handleResubmit} disabled={mutation.isPending} className="w-full" variant="secondary">
                    {mutation.isPending ? 'Enviando...' : 'Resubmeter para aprovação'}
                  </Button>
                </CardContent>
              </Card>
            )}

            {canCancel && (
              <Button onClick={handleCancel} disabled={mutation.isPending} variant="ghost" size="sm" className="w-full text-muted-foreground">
                Cancelar solicitação
              </Button>
            )}

            {/* Decision result */}
            {approval.decision_justification && (
              <Card className={approval.decision === 'approved' ? 'border-emerald-200' : 'border-red-200'}>
                <CardContent className="p-4">
                  <h4 className="text-sm font-semibold mb-1">
                    {approval.decision === 'approved' ? '✅ Aprovada' : '❌ Reprovada'}
                  </h4>
                  <p className="text-xs">{approval.decision_justification}</p>
                  {approval.decided_at && (
                    <p className="text-[10px] text-muted-foreground mt-1">
                      Em {new Date(approval.decided_at).toLocaleString('pt-BR')}
                    </p>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Execution info */}
            {approval.executed_at && (
              <Card className="border-teal-200">
                <CardContent className="p-4">
                  <h4 className="text-sm font-semibold text-teal-700 mb-1">Executado</h4>
                  <p className="text-xs text-muted-foreground">Em {new Date(approval.executed_at).toLocaleString('pt-BR')}</p>
                  {approval.execution_reference_type && (
                    <p className="text-xs mt-1">Ref: {approval.execution_reference_type} / {approval.execution_reference_id}</p>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Events timeline */}
            <Card>
              <CardContent className="p-4">
                <h4 className="text-sm font-semibold mb-2">Histórico</h4>
                {eventsLoading ? (
                  <div className="space-y-2">{[1,2].map(i => <Skeleton key={i} className="h-8 w-full" />)}</div>
                ) : !events?.length ? (
                  <p className="text-xs text-muted-foreground">Nenhum evento</p>
                ) : (
                  <div className="space-y-2">
                    {events.map(ev => (
                      <div key={ev.id} className="flex gap-2 text-xs border-l-2 border-border pl-3 py-1">
                        <div className="flex-1">
                          <p className="font-medium">{ev.description}</p>
                          <p className="text-[10px] text-muted-foreground">
                            {new Date(ev.created_at).toLocaleString('pt-BR')}
                            {ev.performer_type === 'system' && ' • Sistema'}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function ApprovalsPage() {
  const [tab, setTab] = useState('pending');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [selectedApproval, setSelectedApproval] = useState<ApprovalRequest | null>(null);

  const statusMap: Record<string, string[]> = {
    pending: ['pending'],
    adjustments: ['adjustment_requested'],
    resubmitted: ['resubmitted'],
    history: ['approved', 'refused', 'expired', 'cancelled', 'executed'],
  };

  const { data: allApprovals, isLoading } = useApprovalRequests();
  const filtered = (allApprovals || []).filter(a => {
    const statusMatch = statusMap[tab]?.includes(a.status);
    const typeMatch = typeFilter === 'all' || a.approval_type === typeFilter;
    const searchMatch = !search || a.approval_number.toLowerCase().includes(search.toLowerCase()) ||
      JSON.stringify(a.case_snapshot).toLowerCase().includes(search.toLowerCase());
    return statusMatch && typeMatch && searchMatch;
  });

  const pendingCount = (allApprovals || []).filter(a => a.status === 'pending').length;
  const urgentCount = (allApprovals || []).filter(a => a.status === 'pending' && (a.priority === 'urgent' || getHoursRemaining(a.deadline_at) < 12)).length;
  const adjustCount = (allApprovals || []).filter(a => a.status === 'adjustment_requested').length;
  const approvedCount = (allApprovals || []).filter(a => a.status === 'approved' || a.status === 'executed').length;
  const refusedCount = (allApprovals || []).filter(a => a.status === 'refused').length;
  const expiredCount = (allApprovals || []).filter(a => a.status === 'expired').length;

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Fila de Aprovações</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Central de governança e controle de alçada
          </p>
        </div>

        {/* Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <MetricCard label="Pendentes" value={pendingCount} color="text-amber-600" />
          <MetricCard label="Urgentes" value={urgentCount} color="text-red-600" />
          <MetricCard label="Em ajuste" value={adjustCount} color="text-purple-600" />
          <MetricCard label="Aprovadas" value={approvedCount} color="text-emerald-600" />
          <MetricCard label="Reprovadas" value={refusedCount} color="text-red-600" />
          <MetricCard label="Expiradas" value={expiredCount} color="text-muted-foreground" />
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por número, devedor..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-60"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              {APPROVAL_TYPES.map(t => (
                <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Tabs */}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="pending">Pendentes ({pendingCount})</TabsTrigger>
            <TabsTrigger value="adjustments">Em ajuste ({adjustCount})</TabsTrigger>
            <TabsTrigger value="resubmitted">Resubmetidas</TabsTrigger>
            <TabsTrigger value="history">Histórico</TabsTrigger>
          </TabsList>

          <TabsContent value={tab} className="mt-4">
            {isLoading ? (
              <div className="space-y-3">{[1,2,3].map(i => <Skeleton key={i} className="h-24 w-full" />)}</div>
            ) : filtered.length === 0 ? (
              <Card>
                <CardContent className="p-8 text-center">
                  <ClipboardCheck className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                  <p className="text-sm text-muted-foreground">
                    {tab === 'pending' ? 'Nenhuma aprovação pendente' : 'Nenhuma aprovação encontrada'}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {filtered.map(a => (
                  <ApprovalCard key={a.id} approval={a} onOpenDetail={setSelectedApproval} />
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <ApprovalDetailModal
        approval={selectedApproval}
        open={!!selectedApproval}
        onClose={() => setSelectedApproval(null)}
      />
    </AppLayout>
  );
}
