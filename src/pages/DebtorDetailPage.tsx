import { useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { format, differenceInDays } from 'date-fns';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { validateDocument, normalizePhone } from '@/lib/import-utils';
import { cn } from '@/lib/utils';
import {
  ArrowLeft, Edit, Save, X, User, Phone, Mail, MapPin, Briefcase,
  CheckCircle, AlertTriangle, Loader2, ExternalLink, Plus, FileText,
  CalendarIcon, DollarSign, Pencil, Eye, Trash2
} from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { SensitiveData } from '@/components/auth/SensitiveData';
import { formatPhone, formatCurrency } from '@/lib/formatting';

// --- helpers ---
function formatCpfCnpj(value: string, type: 'cpf' | 'cnpj'): string {
  const d = value.replace(/\D/g, '');
  if (type === 'cpf') return d.slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  return d.slice(0, 14).replace(/(\d{2})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1/$2').replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}
// formatPhone e formatCurrency importados de @/lib/formatting
function fmtCurrency(v: number) { return formatCurrency(v); }
function formatCurrencyInput(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  return (parseInt(digits, 10) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function parseCurrency(value: string): number {
  const digits = value.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) / 100 : 0;
}

const UF_OPTIONS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'];
const DEBT_ORIGINS = ['Empréstimo pessoal','Cartão de crédito','Financiamento','Cheque especial','Serviços prestados','Aluguel','Duplicata mercantil','Outro'];

const stageBadge: Record<string, { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }> = {
  novo: { label: 'Novo', variant: 'default' },
  importado: { label: 'Importado', variant: 'secondary' },
  contato_inicial: { label: 'Contato Inicial', variant: 'outline' },
  negociacao: { label: 'Negociação', variant: 'default' },
  acordo: { label: 'Acordo', variant: 'default' },
  inadimplente: { label: 'Inadimplente', variant: 'destructive' },
  judicial: { label: 'Judicial', variant: 'destructive' },
  encerrado: { label: 'Encerrado', variant: 'secondary' },
};

// --- Debt Modal ---
interface DebtModalProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  debtorId: string;
  tenantId: string;
  userId: string;
  debtorName: string;
  editDebt?: any;
  onSaved: () => void;
}

function DebtModal({ open, onOpenChange, debtorId, tenantId, userId, debtorName, editDebt, onSaved }: DebtModalProps) {
  const { toast } = useToast();
  const isEdit = !!editDebt;

  const [originalVal, setOriginalVal] = useState('');
  const [currentVal, setCurrentVal] = useState('');
  const [dueDate, setDueDate] = useState<Date | undefined>();
  const [contract, setContract] = useState('');
  const [origin, setOrigin] = useState('');
  const [description, setDescription] = useState('');
  const [portfolioId, setPortfolioId] = useState('');
  const [priority, setPriority] = useState('media');
  const [assignedTo, setAssignedTo] = useState('');
  const [saving, setSaving] = useState(false);
  const [portfolios, setPortfolios] = useState<{ id: string; name: string }[]>([]);
  const [operators, setOperators] = useState<{ id: string; full_name: string }[]>([]);
  const [newPortfolioName, setNewPortfolioName] = useState('');
  const [showNewPortfolio, setShowNewPortfolio] = useState(false);
  const [creatingPortfolio, setCreatingPortfolio] = useState(false);

  // Load data and pre-fill on open
  useState(() => { /* handled by effect below */ });

  const resetForm = useCallback(() => {
    if (isEdit && editDebt) {
      setOriginalVal(formatCurrencyInput(String(Math.round(editDebt.original_amount * 100))));
      setCurrentVal(formatCurrencyInput(String(Math.round(editDebt.total_amount * 100))));
      setDueDate(new Date(editDebt.due_date));
      setContract(editDebt.external_reference || '');
      setOrigin(editDebt.metadata?.origin || '');
      setDescription(editDebt.metadata?.notes || '');
      setPortfolioId(editDebt.portfolio_id || '');
      setPriority('media');
      setAssignedTo('');
    } else {
      setOriginalVal(''); setCurrentVal(''); setDueDate(undefined);
      setContract(''); setOrigin(''); setDescription('');
      setPortfolioId(''); setPriority('media'); setAssignedTo('');
    }
    setNewPortfolioName(''); setShowNewPortfolio(false);
  }, [isEdit, editDebt]);

  // Load portfolios/operators when modal opens
  const loadedRef = useState(false);
  if (open && !loadedRef[0]) {
    loadedRef[1](true);
    resetForm();
    const pid = isEdit && editDebt?.portfolio_id ? String(editDebt.portfolio_id) : null;
    let pq = supabase.from('client_portfolios').select('id, name').eq('tenant_id', tenantId).order('name');
    pq = pid ? pq.or(`status.neq.arquivada,id.eq.${pid}`) : pq.neq('status', 'arquivada');
    pq.then(({ data }) => { if (data) setPortfolios(data); });
    supabase.from('profiles').select('user_id, full_name').eq('tenant_id', tenantId).then(({ data }) => { if (data) setOperators(data.map(p => ({ id: p.user_id, full_name: p.full_name || 'Sem nome' }))); });
  }
  if (!open && loadedRef[0]) { loadedRef[1](false); }

  const origNum = parseCurrency(originalVal);
  const currNum = parseCurrency(currentVal);
  const daysOverdue = dueDate ? Math.max(0, differenceInDays(new Date(), dueDate)) : 0;
  const canSave = (isEdit || origNum > 0) && currNum > 0 && dueDate && (isEdit || portfolioId);

  const handleCreatePortfolio = useCallback(async () => {
    const name = newPortfolioName.trim();
    if (!name) return;
    setCreatingPortfolio(true);
    try {
      const { data, error } = await supabase.from('client_portfolios').insert({ tenant_id: tenantId, name }).select('id, name').single();
      if (error || !data) throw new Error(error?.message || 'Erro');
      setPortfolios(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      setPortfolioId(data.id);
      setNewPortfolioName(''); setShowNewPortfolio(false);
      toast({ title: 'Carteira criada', description: name });
    } catch (err: any) { toast({ title: 'Erro', description: err.message, variant: 'destructive' }); }
    finally { setCreatingPortfolio(false); }
  }, [newPortfolioName, tenantId, toast]);

  const handleSave = useCallback(async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      if (isEdit) {
        // Edit existing debt
        const beforeState: Record<string, any> = {};
        const afterState: Record<string, any> = {};
        const updates: Record<string, any> = {
          total_amount: currNum,
          due_date: format(dueDate!, 'yyyy-MM-dd'),
          days_overdue: daysOverdue,
          external_reference: contract || null,
          metadata: { origin: origin || null, notes: description || null },
        };
        if (portfolioId) updates.portfolio_id = portfolioId;

        // Diff
        if (editDebt.total_amount !== currNum) { beforeState.total_amount = editDebt.total_amount; afterState.total_amount = currNum; }
        if (editDebt.due_date !== format(dueDate!, 'yyyy-MM-dd')) { beforeState.due_date = editDebt.due_date; afterState.due_date = format(dueDate!, 'yyyy-MM-dd'); }
        if ((editDebt.external_reference || '') !== (contract || '')) { beforeState.external_reference = editDebt.external_reference; afterState.external_reference = contract; }

        const { error } = await supabase.from('debts').update(updates).eq('id', editDebt.id);
        if (error) throw error;

        if (Object.keys(beforeState).length > 0) {
          await supabase.from('audit_logs').insert({
            tenant_id: tenantId, entity_type: 'debt', entity_id: editDebt.id,
            action: 'debt.updated',
            action_description: `Dívida atualizada: ${Object.keys(beforeState).join(', ')}`,
            user_id: userId, actor_type: 'user', source: 'manual_entry', criticality: 'high',
            debtor_id: debtorId, debtor_name: debtorName,
            before_state: beforeState, after_state: afterState,
          });
        }
        toast({ title: 'Dívida atualizada com sucesso' });
      } else {
        // Create new debt + case
        const { data: newDebt, error: debtErr } = await supabase.from('debts').insert({
          tenant_id: tenantId, debtor_id: debtorId,
          original_amount: origNum, total_amount: currNum,
          due_date: format(dueDate!, 'yyyy-MM-dd'), days_overdue: daysOverdue,
          external_reference: contract || null, portfolio_id: portfolioId,
          status: 'aberta' as any,
          metadata: { origin: origin || null, notes: description || null },
        }).select('id').single();
        if (debtErr || !newDebt) throw new Error(debtErr?.message || 'Erro ao criar dívida');

        const { data: newCase, error: caseErr } = await supabase.from('collection_cases').insert({
          tenant_id: tenantId, debtor_id: debtorId, portfolio_id: portfolioId,
          priority, stage: 'novo' as any,
          total_original_value: origNum, total_current_balance: currNum,
          total_debt: currNum, debts_count: 1, overdue_days: daysOverdue,
          created_by: userId,
          assigned_to: assignedTo && assignedTo !== '__none__' ? assignedTo : null,
        }).select('id').single();
        if (caseErr || !newCase) throw new Error(caseErr?.message || 'Erro ao criar caso');

        await supabase.from('audit_logs').insert({
          tenant_id: tenantId, entity_type: 'debt', entity_id: newDebt.id,
          action: 'debt.created',
          action_description: `Nova dívida R$ ${currNum.toFixed(2)} adicionada ao devedor ${debtorName}`,
          user_id: userId, actor_type: 'user', source: 'manual_entry', criticality: 'low',
          debtor_id: debtorId, debtor_name: debtorName, case_id: newCase.id,
        });
        toast({ title: 'Dívida e caso criados com sucesso' });
      }
      onOpenChange(false);
      onSaved();
    } catch (err: any) {
      toast({ title: 'Erro', description: err.message, variant: 'destructive' });
    } finally { setSaving(false); }
  }, [canSave, isEdit, editDebt, origNum, currNum, dueDate, daysOverdue, contract, origin, description, portfolioId, priority, assignedTo, tenantId, debtorId, userId, debtorName, toast, onOpenChange, onSaved]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Editar Dívida' : 'Adicionar Dívida'}</DialogTitle>
          <DialogDescription>{isEdit ? 'Altere os dados da dívida' : 'Criar nova dívida com caso vinculado'}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Valor original (R$) {!isEdit && '*'}</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
                <Input value={originalVal} onChange={e => setOriginalVal(formatCurrencyInput(e.target.value))} placeholder="0,00" className="pl-9" disabled={isEdit} />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Valor atual (R$) *</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
                <Input value={currentVal} onChange={e => setCurrentVal(formatCurrencyInput(e.target.value))} placeholder="0,00" className="pl-9" />
              </div>
              {currNum > origNum && origNum > 0 && (
                <p className="text-xs text-accent flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> Acima do original (pode incluir juros)</p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Data de vencimento *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !dueDate && "text-muted-foreground")}>
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {dueDate ? format(dueDate, 'dd/MM/yyyy') : 'Selecione...'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={dueDate} onSelect={setDueDate} initialFocus className={cn("p-3 pointer-events-auto")} />
                </PopoverContent>
              </Popover>
            </div>
            <div className="space-y-2">
              <Label>Dias em atraso</Label>
              <Input value={dueDate ? `${daysOverdue} dias` : '—'} disabled />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Nº do contrato</Label>
              <Input value={contract} onChange={e => setContract(e.target.value)} placeholder="Contrato" maxLength={100} />
            </div>
            <div className="space-y-2">
              <Label>Origem da dívida</Label>
              <Select value={origin} onValueChange={setOrigin}>
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>{DEBT_ORIGINS.map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Descrição</Label>
            <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder="Observações..." rows={2} maxLength={1000} />
          </div>
          {/* Portfolio + case config (only for new debts) */}
          {!isEdit && (
            <>
              <div className="space-y-2">
                <Label>Carteira *</Label>
                {!showNewPortfolio ? (
                  <div className="flex gap-2">
                    <Select value={portfolioId} onValueChange={setPortfolioId}>
                      <SelectTrigger className="flex-1"><SelectValue placeholder="Selecione..." /></SelectTrigger>
                      <SelectContent>{portfolios.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Button type="button" variant="outline" size="icon" onClick={() => setShowNewPortfolio(true)}><Plus className="h-4 w-4" /></Button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Input value={newPortfolioName} onChange={e => setNewPortfolioName(e.target.value)} placeholder="Nome da carteira" className="flex-1" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleCreatePortfolio(); } }} />
                    <Button size="sm" onClick={handleCreatePortfolio} disabled={creatingPortfolio || !newPortfolioName.trim()} className="gap-1">
                      {creatingPortfolio ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />} Criar
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => { setShowNewPortfolio(false); setNewPortfolioName(''); }}>Cancelar</Button>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label>Prioridade</Label>
                  <Select value={priority} onValueChange={setPriority}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="baixa">Baixa</SelectItem>
                      <SelectItem value="media">Média</SelectItem>
                      <SelectItem value="alta">Alta</SelectItem>
                      <SelectItem value="critica">Crítica</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Operador</Label>
                  <Select value={assignedTo} onValueChange={setAssignedTo}>
                    <SelectTrigger><SelectValue placeholder="Opcional" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Nenhum</SelectItem>
                      {operators.map(o => <SelectItem key={o.id} value={o.id}>{o.full_name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </>
          )}
          {isEdit && (
            <div className="space-y-2">
              <Label>Carteira</Label>
              <Select value={portfolioId} onValueChange={setPortfolioId}>
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>{portfolios.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSave} disabled={saving || !canSave} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? 'Salvando...' : isEdit ? 'Salvar Alterações' : 'Criar Dívida e Caso'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// --- Main Page ---
export default function DebtorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, tenantId } = useAuth();
  const queryClient = useQueryClient();

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editForm, setEditForm] = useState<Record<string, any>>({});
  const [docValidation, setDocValidation] = useState<{ valid: boolean; checked: boolean }>({ valid: false, checked: false });
  const [duplicate, setDuplicate] = useState<{ id: string; name: string } | null>(null);
  const [tagChips, setTagChips] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');

  // Debt modal state
  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<any>(null);
  const [deleteDebtId, setDeleteDebtId] = useState<string | null>(null);
  const [deletingDebt, setDeletingDebt] = useState(false);

  const { data: debtor, isLoading, isError, error: debtorError } = useQuery({
    queryKey: ['debtor', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('debtors').select('*').eq('id', id!).is('deleted_at', null).single();
      if (error) throw error;
      return data;
    },
    enabled: !!id,
  });

  const { data: cases = [] } = useQuery({
    queryKey: ['debtor-cases', id],
    queryFn: async () => {
      const { data } = await supabase
        .from('collection_cases')
        .select('id, stage, priority, total_debt, total_current_balance, portfolio_id, created_at, overdue_days')
        .eq('debtor_id', id!)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });
      return data || [];
    },
    enabled: !!id,
  });

  const { data: debts = [] } = useQuery({
    queryKey: ['debtor-debts', id],
    queryFn: async () => {
      const { data } = await supabase
        .from('debts')
        .select('id, original_amount, total_amount, due_date, status, days_overdue, external_reference, portfolio_id, metadata, created_at')
        .eq('debtor_id', id!)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });
      return data || [];
    },
    enabled: !!id,
  });

  const { data: portfolioMap = {} } = useQuery({
    queryKey: ['client_portfolios-map', tenantId],
    queryFn: async () => {
      const { data } = await supabase.from('client_portfolios').select('id, name').eq('tenant_id', tenantId!);
      const map: Record<string, string> = {};
      data?.forEach(p => { map[p.id] = p.name; });
      return map;
    },
    enabled: !!tenantId,
  });

  const { data: interactions = [] } = useQuery({
    queryKey: ['debtor-interactions', id, cases.map(c => c.id).join(',')],
    queryFn: async () => {
      const caseIds = cases.map(c => c.id);
      if (caseIds.length === 0) return [];
      const { data } = await supabase
        .from('case_contacts')
        .select('id, channel, result, contacted_at, summary')
        .in('case_id', caseIds)
        .order('contacted_at', { ascending: false })
        .limit(20);
      return data || [];
    },
    enabled: !!id && cases.length > 0,
  });

  const refreshAll = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['debtor-debts', id] });
    queryClient.invalidateQueries({ queryKey: ['debtor-cases', id] });
  }, [queryClient, id]);

  // --- Edit debtor ---
  const startEdit = useCallback(() => {
    if (!debtor) return;
    setEditForm({
      name: debtor.name,
      doc_type: debtor.document_type as 'cpf' | 'cnpj',
      document: formatCpfCnpj(debtor.document_number, debtor.document_type as 'cpf' | 'cnpj'),
      phone_primary: debtor.phone_primary ? formatPhone(debtor.phone_primary) : '',
      phone_secondary: debtor.phone_secondary ? formatPhone(debtor.phone_secondary) : '',
      email: debtor.email || '',
      address_street: debtor.address_street || '',
      address_city: debtor.address_city || '',
      address_state: debtor.address_state || '',
      address_zip: debtor.address_zip || '',
      notes: debtor.notes || '',
    });
    setTagChips(debtor.tags || []);
    setDocValidation({ valid: true, checked: true });
    setDuplicate(null);
    setEditing(true);
  }, [debtor]);

  const handleDocBlur = useCallback(() => {
    const cleaned = editForm.document?.replace(/\D/g, '') || '';
    const expectedLen = editForm.doc_type === 'cpf' ? 11 : 14;
    if (cleaned.length !== expectedLen) { setDocValidation({ valid: false, checked: cleaned.length > 0 }); setDuplicate(null); return; }
    const result = validateDocument(cleaned);
    setDocValidation({ valid: result.valid, checked: true });
    if (result.valid && tenantId && debtor && result.cleaned !== debtor.document_number) {
      supabase.from('debtors').select('id, name').eq('document_number', result.cleaned).eq('tenant_id', tenantId).neq('id', debtor.id).is('deleted_at', null).maybeSingle().then(({ data }) => {
        setDuplicate(data ? { id: data.id, name: data.name } : null);
      });
    } else { setDuplicate(null); }
  }, [editForm.document, editForm.doc_type, tenantId, debtor]);

  const handleDeleteDebt = useCallback(async () => {
    if (!deleteDebtId || !tenantId) return;
    setDeletingDebt(true);
    try {
      const { error } = await (supabase as any)
        .from("debts")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", deleteDebtId);
      if (error) throw error;
      toast({ title: "Dívida excluída com sucesso" });
      queryClient.invalidateQueries({ queryKey: ["debtor", id] });
      setDeleteDebtId(null);
    } catch (e: any) {
      toast({ title: "Erro ao excluir dívida", description: e.message, variant: "destructive" });
    } finally {
      setDeletingDebt(false);
    }
  }, [deleteDebtId, tenantId, toast, queryClient, id]);

  const handleDeleteDebtor = useCallback(async () => {
    if (!debtor || !tenantId) return;
    setDeleting(true);
    try {
      const { error } = await (supabase as any)
        .from("debtors")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", debtor.id)
        .eq("tenant_id", tenantId);
      if (error) throw error;
      toast({ title: "Devedor excluído com sucesso" });
      navigate("/debtors");
    } catch (e: any) {
      toast({ title: "Erro ao excluir devedor", description: e.message, variant: "destructive" });
    } finally {
      setDeleting(false);
      setDeleteConfirmOpen(false);
    }
  }, [debtor, tenantId, toast, navigate]);

  const handleSaveEdit = useCallback(async () => {
    if (!debtor || !user || !tenantId || !docValidation.valid) { toast({ title: 'Documento inválido', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const doc = validateDocument(editForm.document.replace(/\D/g, ''));
      const phone1 = normalizePhone((editForm.phone_primary || '').replace(/\D/g, ''));
      const updates: Record<string, any> = {
        name: editForm.name.trim(), document_type: editForm.doc_type, document_number: doc.cleaned,
        phone_primary: phone1.normalized || null,
        phone_secondary: editForm.phone_secondary ? normalizePhone(editForm.phone_secondary.replace(/\D/g, '')).normalized : null,
        email: editForm.email ? editForm.email.toLowerCase().trim() : null,
        address_street: editForm.address_street || null, address_city: editForm.address_city || null,
        address_state: editForm.address_state || null, address_zip: editForm.address_zip?.replace(/\D/g, '') || null,
        notes: editForm.notes || null, tags: tagChips,
      };
      const beforeState: Record<string, any> = {};
      const afterState: Record<string, any> = {};
      for (const key of Object.keys(updates)) {
        if (JSON.stringify((debtor as any)[key]) !== JSON.stringify(updates[key])) {
          beforeState[key] = (debtor as any)[key]; afterState[key] = updates[key];
        }
      }
      const { error } = await supabase.from('debtors').update(updates).eq('id', debtor.id);
      if (error) throw error;
      if (Object.keys(beforeState).length > 0) {
        await supabase.from('audit_logs').insert({
          tenant_id: tenantId, entity_type: 'debtor', entity_id: debtor.id,
          action: 'debtor.updated', action_description: `Devedor ${editForm.name.trim()} atualizado: ${Object.keys(beforeState).join(', ')}`,
          user_id: user.id, actor_type: 'user', source: 'manual_entry', criticality: 'medium',
          debtor_id: debtor.id, debtor_name: editForm.name.trim(), before_state: beforeState, after_state: afterState,
        });
      }
      toast({ title: 'Devedor atualizado com sucesso' });
      setEditing(false);
      queryClient.invalidateQueries({ queryKey: ['debtor', id] });
    } catch (err: any) { toast({ title: 'Erro ao atualizar', description: err.message, variant: 'destructive' }); }
    finally { setSaving(false); }
  }, [debtor, user, tenantId, editForm, tagChips, docValidation, toast, queryClient, id]);

  // --- Loading / Not Found ---
  if (isLoading) return <AppLayout><div className="space-y-4"><Skeleton className="h-8 w-48" /><Skeleton className="h-64 w-full" /></div></AppLayout>;
  if (isError) {
    return (
      <AppLayout>
        <div className="text-center py-12 flex flex-col items-center gap-3 text-destructive">
          <AlertTriangle className="h-5 w-5" />
          <p>{(debtorError as Error)?.message || 'Erro ao carregar devedor'}</p>
          <Button variant="link" onClick={() => navigate('/debtors')}>Voltar</Button>
        </div>
      </AppLayout>
    );
  }
  if (!debtor) return <AppLayout><div className="text-center py-12"><p className="text-muted-foreground">Devedor não encontrado</p><Button variant="link" onClick={() => navigate('/debtors')}>Voltar</Button></div></AppLayout>;

  // Find linked case for a debt
  const findCaseForDebt = (debtPortfolioId: string | null) => {
    if (!debtPortfolioId) return cases[0];
    return cases.find(c => c.portfolio_id === debtPortfolioId) || cases[0];
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={() => navigate('/debtors')}><ArrowLeft className="h-4 w-4" /></Button>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{debtor.name}</h1>
              <p className="text-sm text-muted-foreground">{debtor.document_type?.toUpperCase()}: <SensitiveData value={debtor.document_number} type="cpf" /></p>
            </div>
          </div>
          <div className="flex gap-2">
            {!editing ? (
              <>
                <Button variant="outline" size="sm" className="gap-2" onClick={startEdit}><Edit className="h-4 w-4" /> Editar</Button>
                <Button variant="outline" size="sm" className="gap-2 text-destructive hover:text-destructive" onClick={() => setDeleteConfirmOpen(true)}><Trash2 className="h-4 w-4" /> Excluir</Button>
                <Button size="sm" className="gap-2" onClick={() => navigate('/cases/new')}><Plus className="h-4 w-4" /> Novo Caso</Button>
              </>
            ) : (
              <>
                <Button variant="ghost" size="sm" onClick={() => setEditing(false)} className="gap-1"><X className="h-4 w-4" /> Cancelar</Button>
                <Button size="sm" onClick={handleSaveEdit} disabled={saving} className="gap-1">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Salvar
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            {/* Dados Pessoais */}
            <Card>
              <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><User className="h-4 w-4" /> Dados Pessoais</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {editing ? (
                  <>
                    <div className="space-y-2"><Label>Nome completo</Label><Input value={editForm.name} onChange={e => setEditForm(p => ({ ...p, name: e.target.value }))} /></div>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="space-y-2">
                        <Label>Tipo</Label>
                        <Select value={editForm.doc_type} onValueChange={v => setEditForm(p => ({ ...p, doc_type: v, document: '' }))}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="cpf">CPF</SelectItem><SelectItem value="cnpj">CNPJ</SelectItem></SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-2 space-y-2">
                        <Label>{editForm.doc_type?.toUpperCase()}</Label>
                        <div className="relative">
                          <Input value={editForm.document} onChange={e => setEditForm(p => ({ ...p, document: formatCpfCnpj(e.target.value, p.doc_type) }))} onBlur={handleDocBlur} className={docValidation.checked ? (docValidation.valid ? 'border-primary pr-8' : 'border-destructive pr-8') : ''} />
                          {docValidation.checked && <span className="absolute right-3 top-1/2 -translate-y-1/2">{docValidation.valid ? <CheckCircle className="h-4 w-4 text-primary" /> : <AlertTriangle className="h-4 w-4 text-destructive" />}</span>}
                        </div>
                        {duplicate && <Alert className="py-2"><AlertTriangle className="h-4 w-4" /><AlertDescription className="text-xs">Duplicado: <strong>{duplicate.name}</strong> <Link to={`/debtors/${duplicate.id}`} className="text-primary underline"><ExternalLink className="h-3 w-3 inline" /></Link></AlertDescription></Alert>}
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div><span className="text-muted-foreground">Nome</span><p className="font-medium">{debtor.name}</p></div>
                    <div><span className="text-muted-foreground">{debtor.document_type?.toUpperCase()}</span><p className="font-medium"><SensitiveData value={debtor.document_number} type="cpf" /></p></div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Contato */}
            <Card>
              <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Phone className="h-4 w-4" /> Contato</CardTitle></CardHeader>
              <CardContent>
                {editing ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2"><Label>Telefone principal</Label><Input value={editForm.phone_primary} onChange={e => setEditForm(p => ({ ...p, phone_primary: formatPhone(e.target.value) }))} /></div>
                    <div className="space-y-2"><Label>Telefone secundário</Label><Input value={editForm.phone_secondary} onChange={e => setEditForm(p => ({ ...p, phone_secondary: formatPhone(e.target.value) }))} /></div>
                    <div className="col-span-2 space-y-2"><Label>E-mail</Label><Input type="email" value={editForm.email} onChange={e => setEditForm(p => ({ ...p, email: e.target.value }))} /></div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div className="flex items-center gap-2"><Phone className="h-3 w-3 text-muted-foreground" /><span>{debtor.phone_primary || '—'}</span></div>
                    {debtor.phone_secondary && <div className="flex items-center gap-2"><Phone className="h-3 w-3 text-muted-foreground" /><span>{debtor.phone_secondary}</span></div>}
                    <div className="flex items-center gap-2"><Mail className="h-3 w-3 text-muted-foreground" /><span>{debtor.email || '—'}</span></div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Endereço */}
            <Card>
              <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><MapPin className="h-4 w-4" /> Endereço</CardTitle></CardHeader>
              <CardContent>
                {editing ? (
                  <div className="space-y-3">
                    <Input value={editForm.address_street} onChange={e => setEditForm(p => ({ ...p, address_street: e.target.value }))} placeholder="Rua" />
                    <div className="grid grid-cols-3 gap-3">
                      <Input value={editForm.address_city} onChange={e => setEditForm(p => ({ ...p, address_city: e.target.value }))} placeholder="Cidade" />
                      <Select value={editForm.address_state || '__empty__'} onValueChange={v => setEditForm(p => ({ ...p, address_state: v === '__empty__' ? '' : v }))}>
                        <SelectTrigger><SelectValue placeholder="UF" /></SelectTrigger>
                        <SelectContent><SelectItem value="__empty__">—</SelectItem>{UF_OPTIONS.map(uf => <SelectItem key={uf} value={uf}>{uf}</SelectItem>)}</SelectContent>
                      </Select>
                      <Input value={editForm.address_zip} onChange={e => setEditForm(p => ({ ...p, address_zip: e.target.value }))} placeholder="CEP" />
                    </div>
                  </div>
                ) : (
                  <p className="text-sm">{[debtor.address_street, debtor.address_city, debtor.address_state].filter(Boolean).join(', ') || '—'}{debtor.address_zip && ` — CEP ${debtor.address_zip}`}</p>
                )}
              </CardContent>
            </Card>

            {/* Tags / Notes (edit mode) */}
            {editing && (
              <Card>
                <CardHeader className="pb-3"><CardTitle className="text-sm">Tags e Observações</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex gap-2">
                    <Input value={tagInput} onChange={e => setTagInput(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); const t = tagInput.trim(); if (t && !tagChips.includes(t)) setTagChips(prev => [...prev, t]); setTagInput(''); } }} placeholder="Nova tag..." />
                    <Button variant="outline" size="sm" onClick={() => { const t = tagInput.trim(); if (t && !tagChips.includes(t)) setTagChips(prev => [...prev, t]); setTagInput(''); }}>Adicionar</Button>
                  </div>
                  {tagChips.length > 0 && <div className="flex gap-1 flex-wrap">{tagChips.map(t => <Badge key={t} variant="secondary" className="gap-1 text-xs">{t}<button onClick={() => setTagChips(prev => prev.filter(x => x !== t))} className="hover:text-destructive"><X className="h-3 w-3" /></button></Badge>)}</div>}
                  <Textarea value={editForm.notes} onChange={e => setEditForm(p => ({ ...p, notes: e.target.value }))} placeholder="Observações..." rows={3} />
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right sidebar */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3"><CardTitle className="text-sm">Score de Recuperação</CardTitle></CardHeader>
              <CardContent>
                <div className="flex items-center gap-3">
                  <div className="text-3xl font-bold">{debtor.contact_score ?? 50}</div>
                  <div className="flex-1">
                    <div className="h-2 bg-muted rounded-full">
                      <div className={`h-full rounded-full transition-all ${(debtor.contact_score ?? 50) > 70 ? 'bg-primary' : (debtor.contact_score ?? 50) > 40 ? 'bg-accent' : 'bg-destructive'}`} style={{ width: `${debtor.contact_score ?? 50}%` }} />
                    </div>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground mt-2">Baseado em: histórico de contato, pagamentos anteriores e tempo em cobrança.</p>
              </CardContent>
            </Card>

            {!editing && debtor.tags && debtor.tags.length > 0 && (
              <Card>
                <CardHeader className="pb-3"><CardTitle className="text-sm">Tags</CardTitle></CardHeader>
                <CardContent><div className="flex gap-1 flex-wrap">{debtor.tags.map((t: string) => <Badge key={t} variant="secondary" className="text-xs">{t}</Badge>)}</div></CardContent>
              </Card>
            )}
            {!editing && debtor.notes && (
              <Card>
                <CardHeader className="pb-3"><CardTitle className="text-sm">Observações</CardTitle></CardHeader>
                <CardContent><p className="text-sm text-muted-foreground whitespace-pre-wrap">{debtor.notes}</p></CardContent>
              </Card>
            )}

            {/* Summary */}
            <Card>
              <CardHeader className="pb-3"><CardTitle className="text-sm">Resumo</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Casos</span><span className="font-medium">{cases.length}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Dívidas</span><span className="font-medium">{debts.length}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Total em dívidas</span><span className="font-semibold">{fmtCurrency(debts.reduce((s, d) => s + (d.total_amount || 0), 0))}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Interações</span><span className="font-medium">{interactions.length}</span></div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Cases */}
        <Card>
          <CardHeader className="flex-row items-center justify-between pb-3">
            <CardTitle className="text-sm flex items-center gap-2"><Briefcase className="h-4 w-4" /> Casos Vinculados</CardTitle>
            <Button variant="outline" size="sm" className="gap-1" onClick={() => navigate('/cases/new')}><Plus className="h-3 w-3" /> Novo Caso</Button>
          </CardHeader>
          <CardContent>
            {cases.length === 0 ? <p className="text-sm text-muted-foreground text-center py-4">Nenhum caso vinculado</p> : (
              <div className="space-y-2">
                {cases.map(c => {
                  const sb = stageBadge[c.stage || ''] || { label: c.stage, variant: 'outline' as const };
                  return (
                    <Link key={c.id} to={`/cases/${c.id}`} className="flex items-center justify-between p-3 rounded-lg border hover:bg-muted/50 transition-colors">
                      <div className="flex items-center gap-3">
                        <Badge variant={sb.variant}>{sb.label}</Badge>
                        <span className="text-sm font-medium">{fmtCurrency(c.total_debt || c.total_current_balance || 0)}</span>
                        {c.portfolio_id && portfolioMap[c.portfolio_id] && <span className="text-xs text-muted-foreground">{portfolioMap[c.portfolio_id]}</span>}
                        {c.overdue_days && c.overdue_days > 0 && <span className="text-xs text-destructive">{c.overdue_days}d atraso</span>}
                      </div>
                      <span className="text-xs text-muted-foreground">{format(new Date(c.created_at), 'dd/MM/yyyy')}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Debts */}
        <Card>
          <CardHeader className="flex-row items-center justify-between pb-3">
            <CardTitle className="text-sm flex items-center gap-2"><DollarSign className="h-4 w-4" /> Dívidas</CardTitle>
            <Button variant="outline" size="sm" className="gap-1" onClick={() => { setEditingDebt(null); setDebtModalOpen(true); }}>
              <Plus className="h-3 w-3" /> Adicionar Dívida
            </Button>
          </CardHeader>
          <CardContent>
            {debts.length === 0 ? (
              <div className="text-center py-6">
                <p className="text-sm text-muted-foreground mb-3">Nenhuma dívida cadastrada</p>
                <Button variant="outline" size="sm" className="gap-1" onClick={() => { setEditingDebt(null); setDebtModalOpen(true); }}>
                  <Plus className="h-3 w-3" /> Adicionar primeira dívida
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {debts.map(d => {
                  const isOverdue = (d.days_overdue || 0) > 0;
                  const meta = d.metadata as any;
                  const linkedCase = findCaseForDebt(d.portfolio_id);
                  const caseStage = linkedCase ? (stageBadge[linkedCase.stage || ''] || { label: linkedCase.stage, variant: 'outline' as const }) : null;

                  return (
                    <div key={d.id} className="flex items-center justify-between p-3 rounded-lg border">
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold">{fmtCurrency(d.total_amount)}</span>
                          {d.original_amount !== d.total_amount && (
                            <span className="text-xs text-muted-foreground line-through">{fmtCurrency(d.original_amount)}</span>
                          )}
                          {isOverdue ? (
                            <Badge variant="destructive" className="text-[10px]">{d.days_overdue}d atraso</Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px]">Em dia</Badge>
                          )}
                          <Badge variant="outline" className="text-[10px]">{d.status}</Badge>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-muted-foreground">
                          <span>Venc: {format(new Date(d.due_date), 'dd/MM/yyyy')}</span>
                          {d.external_reference && <span className="font-mono">{d.external_reference}</span>}
                          {meta?.origin && <span>{meta.origin}</span>}
                          {d.portfolio_id && portfolioMap[d.portfolio_id] && <span>{portfolioMap[d.portfolio_id]}</span>}
                          {caseStage && <Badge variant={caseStage.variant} className="text-[10px]">{caseStage.label}</Badge>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setEditingDebt(d); setDebtModalOpen(true); }} title="Editar dívida">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => setDeleteDebtId(d.id)} title="Excluir dívida">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                        {linkedCase && (
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => navigate(`/cases/${linkedCase.id}`)} title="Ver caso">
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Interactions */}
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-sm flex items-center gap-2"><Phone className="h-4 w-4" /> Histórico de Interações</CardTitle></CardHeader>
          <CardContent>
            {interactions.length === 0 ? <p className="text-sm text-muted-foreground text-center py-4">Nenhuma interação registrada</p> : (
              <div className="space-y-3">
                {interactions.map(i => (
                  <div key={i.id} className="flex items-start gap-3 p-3 rounded-lg border">
                    <Badge variant="outline" className="text-[10px] shrink-0">{i.channel}</Badge>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm">{i.summary || 'Sem resumo'}</p>
                      <p className="text-xs text-muted-foreground mt-1">{format(new Date(i.contacted_at), 'dd/MM/yyyy HH:mm')} — {i.result}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Debt Modal */}
      {tenantId && user && debtor && (
        <DebtModal
          open={debtModalOpen}
          onOpenChange={setDebtModalOpen}
          debtorId={debtor.id}
          tenantId={tenantId}
          userId={user.id}
          debtorName={debtor.name}
          editDebt={editingDebt}
          onSaved={refreshAll}
        />
      )}
      <AlertDialog open={!!deleteDebtId} onOpenChange={() => setDeleteDebtId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir dívida</AlertDialogTitle>
            <AlertDialogDescription>
              Confirma a exclusão desta dívida? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingDebt}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              disabled={deletingDebt}
              onClick={(e) => { e.preventDefault(); handleDeleteDebt(); }}
            >
              {deletingDebt ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir devedor</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir <strong>{debtor?.name}</strong>? Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              disabled={deleting}
              onClick={(e) => { e.preventDefault(); handleDeleteDebtor(); }}
            >
              {deleting ? "Excluindo..." : "Excluir"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
