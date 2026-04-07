import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { format, differenceInDays } from 'date-fns';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { validateDocument, normalizePhone } from '@/lib/import-utils';
import { cn } from '@/lib/utils';
import { CheckCircle, AlertTriangle, Loader2, ExternalLink, X, User, Phone, Mail, MapPin, Settings, Plus, CalendarIcon, DollarSign } from 'lucide-react';

function formatCpfCnpj(value: string, type: 'cpf' | 'cnpj'): string {
  const digits = value.replace(/\D/g, '');
  if (type === 'cpf') {
    return digits.slice(0, 11)
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return digits.slice(0, 14)
    .replace(/(\d{2})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 10) {
    return digits.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
  }
  return digits.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
}

function formatCurrency(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  const num = parseInt(digits, 10) / 100;
  return num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function parseCurrencyToNumber(value: string): number {
  const digits = value.replace(/\D/g, '');
  if (!digits) return 0;
  return parseInt(digits, 10) / 100;
}

interface FormData {
  name: string;
  doc_type: 'cpf' | 'cnpj';
  document: string;
  phone_primary: string;
  phone_secondary: string;
  email: string;
  contact_time: string;
  cep: string;
  address_street: string;
  address_neighborhood: string;
  address_city: string;
  address_state: string;
  address_complement: string;
  portfolio_id: string;
  tags: string;
  notes: string;
  // Debt fields
  debt_original: string;
  debt_current: string;
  debt_contract: string;
  debt_origin: string;
  debt_notes: string;
  // Case config
  priority: string;
  assigned_to: string;
}

const initialForm: FormData = {
  name: '', doc_type: 'cpf', document: '', phone_primary: '', phone_secondary: '',
  email: '', contact_time: '', cep: '', address_street: '', address_neighborhood: '',
  address_city: '', address_state: '', address_complement: '',
  portfolio_id: '', tags: '', notes: '',
  debt_original: '', debt_current: '', debt_contract: '', debt_origin: '', debt_notes: '',
  priority: 'media', assigned_to: '',
};

const UF_OPTIONS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'];

const DEBT_ORIGINS = [
  'Empréstimo pessoal', 'Cartão de crédito', 'Financiamento',
  'Cheque especial', 'Serviços prestados', 'Aluguel',
  'Duplicata mercantil', 'Outro',
];

interface NewDebtorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}

export function NewDebtorModal({ open, onOpenChange, onCreated }: NewDebtorModalProps) {
  const { toast } = useToast();
  const { user, tenantId } = useAuth();

  const [form, setForm] = useState<FormData>(initialForm);
  const [docValidation, setDocValidation] = useState<{ valid: boolean; checked: boolean }>({ valid: false, checked: false });
  const [duplicate, setDuplicate] = useState<{ id: string; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingCep, setLoadingCep] = useState(false);
  const [portfolios, setPortfolios] = useState<{ id: string; name: string }[]>([]);
  const [operators, setOperators] = useState<{ id: string; full_name: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [tagChips, setTagChips] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [newPortfolioName, setNewPortfolioName] = useState('');
  const [creatingPortfolio, setCreatingPortfolio] = useState(false);
  const [showNewPortfolio, setShowNewPortfolio] = useState(false);
  const [debtDueDate, setDebtDueDate] = useState<Date | undefined>();
  const [debtEntryDate, setDebtEntryDate] = useState<Date | undefined>(new Date());

  useEffect(() => {
    if (!open) {
      setForm(initialForm);
      setDocValidation({ valid: false, checked: false });
      setDuplicate(null);
      setErrors({});
      setTagChips([]);
      setTagInput('');
      setNewPortfolioName('');
      setShowNewPortfolio(false);
      setDebtDueDate(undefined);
      setDebtEntryDate(new Date());
      return;
    }
    if (tenantId) {
      supabase.from('client_portfolios').select('id, name').eq('tenant_id', tenantId).neq('status', 'arquivada').order('name').then(({ data }) => {
        if (data) setPortfolios(data);
      });
      supabase.from('profiles').select('user_id, full_name').eq('tenant_id', tenantId).then(({ data }) => {
        if (data) setOperators(data.map(p => ({ id: p.user_id, full_name: p.full_name || 'Sem nome' })));
      });
    }
  }, [open, tenantId]);

  const updateField = useCallback((field: keyof FormData, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setErrors(prev => { const n = { ...prev }; delete n[field]; return n; });
  }, []);

  const handleDocBlur = useCallback(() => {
    const cleaned = form.document.replace(/\D/g, '');
    const expectedLen = form.doc_type === 'cpf' ? 11 : 14;
    if (cleaned.length !== expectedLen) {
      setDocValidation({ valid: false, checked: cleaned.length > 0 });
      setDuplicate(null);
      return;
    }
    const result = validateDocument(cleaned);
    setDocValidation({ valid: result.valid, checked: true });
    if (result.valid && tenantId) {
      supabase.from('debtors').select('id, name').eq('document_number', result.cleaned).eq('tenant_id', tenantId).is('deleted_at', null).maybeSingle().then(({ data }) => {
        setDuplicate(data ? { id: data.id, name: data.name } : null);
      });
    } else {
      setDuplicate(null);
    }
  }, [form.document, form.doc_type, tenantId]);

  const handleCepBlur = useCallback(async () => {
    const cep = form.cep.replace(/\D/g, '');
    if (cep.length !== 8) return;
    setLoadingCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const data = await res.json();
      if (!data.erro) {
        setForm(prev => ({
          ...prev,
          address_street: data.logradouro || prev.address_street,
          address_neighborhood: data.bairro || prev.address_neighborhood,
          address_city: data.localidade || prev.address_city,
          address_state: data.uf || prev.address_state,
        }));
      }
    } catch { /* ignore */ }
    setLoadingCep(false);
  }, [form.cep]);

  const addTag = useCallback(() => {
    const t = tagInput.trim();
    if (t && !tagChips.includes(t)) {
      setTagChips(prev => [...prev, t]);
    }
    setTagInput('');
  }, [tagInput, tagChips]);

  const removeTag = useCallback((tag: string) => {
    setTagChips(prev => prev.filter(t => t !== tag));
  }, []);

  const handleCreatePortfolio = useCallback(async () => {
    const name = newPortfolioName.trim();
    if (!name || !tenantId) return;
    setCreatingPortfolio(true);
    try {
      const { data, error } = await supabase.from('client_portfolios').insert({ tenant_id: tenantId, name }).select('id, name').single();
      if (error || !data) throw new Error(error?.message || 'Erro ao criar carteira');
      setPortfolios(prev => [...prev, data].sort((a, b) => a.name.localeCompare(b.name)));
      updateField('portfolio_id', data.id);
      setNewPortfolioName('');
      setShowNewPortfolio(false);
      toast({ title: 'Carteira criada', description: name });
    } catch (err: any) {
      toast({ title: 'Erro ao criar carteira', description: err.message, variant: 'destructive' });
    } finally {
      setCreatingPortfolio(false);
    }
  }, [newPortfolioName, tenantId, updateField, toast]);

  const debtOriginalNum = parseCurrencyToNumber(form.debt_original);
  const debtCurrentNum = parseCurrencyToNumber(form.debt_current);
  const daysOverdue = debtDueDate ? Math.max(0, differenceInDays(new Date(), debtDueDate)) : 0;
  const valueWarning = debtCurrentNum > 0 && debtOriginalNum > 0 && debtCurrentNum > debtOriginalNum;

  const validate = useCallback((): boolean => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Nome é obrigatório';
    if (!form.document.trim()) errs.document = 'Documento é obrigatório';
    else if (!docValidation.valid) errs.document = `${form.doc_type.toUpperCase()} inválido`;
    if (!form.phone_primary.trim()) errs.phone_primary = 'Telefone é obrigatório';
    else {
      const ph = normalizePhone(form.phone_primary.replace(/\D/g, ''));
      if (!ph.valid) errs.phone_primary = 'Telefone inválido (DDD + número)';
    }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'E-mail inválido';
    if (!form.portfolio_id) errs.portfolio_id = 'Carteira é obrigatória';
    if (!form.debt_original.trim() || debtOriginalNum <= 0) errs.debt_original = 'Valor original é obrigatório';
    if (!form.debt_current.trim() || debtCurrentNum <= 0) errs.debt_current = 'Valor atual é obrigatório';
    if (!debtDueDate) errs.debt_due_date = 'Data de vencimento é obrigatória';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }, [form, docValidation, debtOriginalNum, debtCurrentNum, debtDueDate]);

  const canSave = form.name.trim() && form.document.trim() && docValidation.valid && form.phone_primary.trim() && form.portfolio_id && debtOriginalNum > 0 && debtCurrentNum > 0 && debtDueDate;

  const handleSave = useCallback(async () => {
    if (!validate()) return;
    if (!user || !tenantId) return;
    setSaving(true);
    try {
      const doc = validateDocument(form.document.replace(/\D/g, ''));
      const phone1 = normalizePhone(form.phone_primary.replace(/\D/g, ''));
      const phone2 = form.phone_secondary ? normalizePhone(form.phone_secondary.replace(/\D/g, '')) : null;

      const streetFull = [form.address_street, form.address_complement].filter(Boolean).join(', ');
      const streetWithNeighborhood = [streetFull, form.address_neighborhood].filter(Boolean).join(' - ');

      // 1. Create debtor
      const { data: newDebtor, error: debErr } = await supabase.from('debtors').insert({
        tenant_id: tenantId,
        name: form.name.trim(),
        document_type: doc.type || form.doc_type,
        document_number: doc.cleaned,
        phone_primary: phone1.normalized,
        phone_secondary: phone2?.normalized || null,
        email: form.email ? form.email.toLowerCase().trim() : null,
        address_street: streetWithNeighborhood || null,
        address_city: form.address_city || null,
        address_state: form.address_state || null,
        address_zip: form.cep.replace(/\D/g, '') || null,
        tags: tagChips.length > 0 ? tagChips : [],
        notes: form.notes || null,
      }).select('id').single();

      if (debErr || !newDebtor) throw new Error(debErr?.message || 'Erro ao criar devedor');

      // 2. Create debt
      const { data: newDebt, error: debtErr } = await supabase.from('debts').insert({
        tenant_id: tenantId,
        debtor_id: newDebtor.id,
        original_amount: debtOriginalNum,
        total_amount: debtCurrentNum,
        due_date: format(debtDueDate!, 'yyyy-MM-dd'),
        days_overdue: daysOverdue,
        external_reference: form.debt_contract || null,
        portfolio_id: form.portfolio_id,
        status: 'aberta' as any,
        metadata: {
          origin: form.debt_origin || null,
          notes: form.debt_notes || null,
          entry_date: debtEntryDate ? format(debtEntryDate, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
        },
      }).select('id').single();

      if (debtErr || !newDebt) throw new Error(debtErr?.message || 'Erro ao criar dívida');

      // 3. Create collection case
      const { data: newCase, error: caseErr } = await supabase.from('collection_cases').insert({
        tenant_id: tenantId,
        debtor_id: newDebtor.id,
        portfolio_id: form.portfolio_id,
        priority: form.priority || 'media',
        stage: 'novo' as any,
        total_original_value: debtOriginalNum,
        total_current_balance: debtCurrentNum,
        total_debt: debtCurrentNum,
        debts_count: 1,
        overdue_days: daysOverdue,
        created_by: user.id,
        assigned_to: form.assigned_to || null,
        tags: tagChips.length > 0 ? tagChips : [],
      }).select('id').single();

      if (caseErr || !newCase) throw new Error(caseErr?.message || 'Erro ao criar caso');

      // 4. Audit log
      await supabase.from('audit_logs').insert({
        tenant_id: tenantId,
        entity_type: 'debtor',
        entity_id: newDebtor.id,
        action: 'debtor.created',
        action_description: `Devedor ${form.name.trim()} (${doc.type?.toUpperCase()} ${doc.cleaned}) cadastrado manualmente com dívida de R$ ${debtCurrentNum.toFixed(2)}`,
        user_id: user.id,
        actor_type: 'user',
        source: 'manual_entry',
        criticality: 'low',
        debtor_id: newDebtor.id,
        debtor_name: form.name.trim(),
        case_id: newCase.id,
      });

      toast({ title: 'Devedor cadastrado com sucesso', description: `${form.name.trim()} — Caso criado automaticamente` });
      onOpenChange(false);
      onCreated();
    } catch (err: any) {
      console.error('Error creating debtor:', err);
      toast({ title: 'Erro ao cadastrar devedor', description: err.message || 'Tente novamente', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }, [validate, user, tenantId, form, tagChips, toast, onOpenChange, onCreated, debtOriginalNum, debtCurrentNum, debtDueDate, debtEntryDate, daysOverdue]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Novo Devedor</DialogTitle>
          <DialogDescription>Cadastre um novo devedor com dívida e caso vinculado</DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Personal Data */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2"><User className="h-4 w-4" /> Dados Pessoais</h3>
            <div className="space-y-2">
              <Label htmlFor="debtor-name">Nome completo *</Label>
              <Input id="debtor-name" value={form.name} onChange={e => updateField('name', e.target.value)} placeholder="Nome do devedor" maxLength={200} />
              {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label>Tipo *</Label>
                <Select value={form.doc_type} onValueChange={(v: 'cpf' | 'cnpj') => {
                  updateField('doc_type', v);
                  updateField('document', '');
                  setDocValidation({ valid: false, checked: false });
                  setDuplicate(null);
                }}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cpf">CPF</SelectItem>
                    <SelectItem value="cnpj">CNPJ</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="col-span-2 space-y-2">
                <Label htmlFor="debtor-doc">{form.doc_type.toUpperCase()} *</Label>
                <div className="relative">
                  <Input
                    id="debtor-doc"
                    value={form.document}
                    onChange={e => updateField('document', formatCpfCnpj(e.target.value, form.doc_type))}
                    onBlur={handleDocBlur}
                    placeholder={form.doc_type === 'cpf' ? '000.000.000-00' : '00.000.000/0000-00'}
                    maxLength={form.doc_type === 'cpf' ? 14 : 18}
                    className={docValidation.checked ? (docValidation.valid ? 'border-primary pr-8' : 'border-destructive pr-8') : ''}
                  />
                  {docValidation.checked && (
                    <span className="absolute right-3 top-1/2 -translate-y-1/2">
                      {docValidation.valid
                        ? <CheckCircle className="h-4 w-4 text-primary" />
                        : <AlertTriangle className="h-4 w-4 text-destructive" />}
                    </span>
                  )}
                </div>
                {errors.document && <p className="text-xs text-destructive">{errors.document}</p>}
                {docValidation.checked && docValidation.valid && (
                  <Badge variant="outline" className="text-xs">{form.doc_type.toUpperCase()} válido</Badge>
                )}
                {duplicate && (
                  <Alert className="mt-1 py-2">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription className="text-xs">
                      Este {form.doc_type.toUpperCase()} já está cadastrado: <strong>{duplicate.name}</strong>
                      <Link to={`/debtors/${duplicate.id}`} className="ml-1 text-primary underline inline-flex items-center gap-0.5" onClick={() => onOpenChange(false)}>
                        Ver devedor <ExternalLink className="h-3 w-3" />
                      </Link>
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </div>
          </div>

          <Separator />

          {/* Contact */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2"><Phone className="h-4 w-4" /> Contato</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="debtor-phone1">Telefone principal *</Label>
                <Input id="debtor-phone1" value={form.phone_primary} onChange={e => updateField('phone_primary', formatPhone(e.target.value))} placeholder="(11) 99999-9999" maxLength={15} />
                {errors.phone_primary && <p className="text-xs text-destructive">{errors.phone_primary}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="debtor-phone2">Telefone secundário</Label>
                <Input id="debtor-phone2" value={form.phone_secondary} onChange={e => updateField('phone_secondary', formatPhone(e.target.value))} placeholder="(11) 99999-9999" maxLength={15} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="debtor-email" className="flex items-center gap-1"><Mail className="h-3 w-3" /> E-mail</Label>
                <Input id="debtor-email" type="email" value={form.email} onChange={e => updateField('email', e.target.value)} placeholder="email@exemplo.com" maxLength={255} />
                {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
              </div>
              <div className="space-y-2">
                <Label>Melhor horário</Label>
                <Select value={form.contact_time} onValueChange={v => updateField('contact_time', v)}>
                  <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manha">Manhã</SelectItem>
                    <SelectItem value="tarde">Tarde</SelectItem>
                    <SelectItem value="noite">Noite</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <Separator />

          {/* Address */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2"><MapPin className="h-4 w-4" /> Endereço</h3>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="debtor-cep">CEP</Label>
                <Input
                  id="debtor-cep"
                  value={form.cep}
                  onChange={e => updateField('cep', e.target.value.replace(/\D/g, '').replace(/(\d{5})(\d)/, '$1-$2'))}
                  onBlur={handleCepBlur}
                  placeholder="00000-000"
                  maxLength={9}
                />
                {loadingCep && <p className="text-xs text-muted-foreground">Buscando CEP...</p>}
              </div>
              <div className="col-span-2 space-y-2">
                <Label htmlFor="debtor-street">Rua e número</Label>
                <Input id="debtor-street" value={form.address_street} onChange={e => updateField('address_street', e.target.value)} placeholder="Rua, número" maxLength={300} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label htmlFor="debtor-compl">Complemento</Label>
                <Input id="debtor-compl" value={form.address_complement} onChange={e => updateField('address_complement', e.target.value)} placeholder="Apto, sala..." maxLength={100} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="debtor-bairro">Bairro</Label>
                <Input id="debtor-bairro" value={form.address_neighborhood} onChange={e => updateField('address_neighborhood', e.target.value)} placeholder="Bairro" maxLength={100} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="debtor-city">Cidade</Label>
                <Input id="debtor-city" value={form.address_city} onChange={e => updateField('address_city', e.target.value)} placeholder="Cidade" maxLength={100} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label>Estado</Label>
                <Select value={form.address_state} onValueChange={v => updateField('address_state', v)}>
                  <SelectTrigger><SelectValue placeholder="UF" /></SelectTrigger>
                  <SelectContent>{UF_OPTIONS.map(uf => <SelectItem key={uf} value={uf}>{uf}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <Separator />

          {/* Debt Data */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2"><DollarSign className="h-4 w-4" /> Dados da Dívida</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Valor original (R$) *</Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
                  <Input
                    value={form.debt_original}
                    onChange={e => updateField('debt_original', formatCurrency(e.target.value))}
                    placeholder="0,00"
                    className="pl-9"
                  />
                </div>
                {errors.debt_original && <p className="text-xs text-destructive">{errors.debt_original}</p>}
              </div>
              <div className="space-y-2">
                <Label>Valor atual (R$) *</Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">R$</span>
                  <Input
                    value={form.debt_current}
                    onChange={e => updateField('debt_current', formatCurrency(e.target.value))}
                    placeholder="0,00"
                    className="pl-9"
                  />
                </div>
                {errors.debt_current && <p className="text-xs text-destructive">{errors.debt_current}</p>}
                {valueWarning && (
                  <p className="text-xs text-accent flex items-center gap-1"><AlertTriangle className="h-3 w-3" /> Valor atual maior que original (pode incluir juros)</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Data de vencimento *</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !debtDueDate && "text-muted-foreground")}>
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {debtDueDate ? format(debtDueDate, 'dd/MM/yyyy') : 'Selecione...'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={debtDueDate} onSelect={setDebtDueDate} initialFocus className={cn("p-3 pointer-events-auto")} />
                  </PopoverContent>
                </Popover>
                {errors.debt_due_date && <p className="text-xs text-destructive">{errors.debt_due_date}</p>}
                {debtDueDate && daysOverdue > 0 && (
                  <Badge variant="outline" className="text-xs">{daysOverdue} dias em atraso</Badge>
                )}
              </div>
              <div className="space-y-2">
                <Label>Data de entrada na carteira</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !debtEntryDate && "text-muted-foreground")}>
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {debtEntryDate ? format(debtEntryDate, 'dd/MM/yyyy') : 'Selecione...'}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar mode="single" selected={debtEntryDate} onSelect={setDebtEntryDate} initialFocus className={cn("p-3 pointer-events-auto")} />
                  </PopoverContent>
                </Popover>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Nº do contrato</Label>
                <Input value={form.debt_contract} onChange={e => updateField('debt_contract', e.target.value)} placeholder="Contrato / referência" maxLength={100} />
              </div>
              <div className="space-y-2">
                <Label>Origem da dívida</Label>
                <Select value={form.debt_origin} onValueChange={v => updateField('debt_origin', v)}>
                  <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                  <SelectContent>{DEBT_ORIGINS.map(o => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Observações da dívida</Label>
              <Textarea value={form.debt_notes} onChange={e => updateField('debt_notes', e.target.value)} placeholder="Detalhes adicionais..." rows={2} maxLength={1000} />
            </div>
          </div>

          <Separator />

          {/* Config */}
          <div className="space-y-3">
            <h3 className="text-sm font-semibold flex items-center gap-2"><Settings className="h-4 w-4" /> Configuração do Caso</h3>
            <div className="space-y-2">
              <Label>Carteira de destino *</Label>
              {!showNewPortfolio ? (
                <div className="flex gap-2">
                  <Select value={form.portfolio_id} onValueChange={v => updateField('portfolio_id', v)}>
                    <SelectTrigger className="flex-1"><SelectValue placeholder="Selecione uma carteira" /></SelectTrigger>
                    <SelectContent>{portfolios.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button type="button" variant="outline" size="icon" onClick={() => setShowNewPortfolio(true)} title="Criar nova carteira">
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <Input
                    value={newPortfolioName}
                    onChange={e => setNewPortfolioName(e.target.value)}
                    placeholder="Nome da nova carteira"
                    maxLength={100}
                    className="flex-1"
                    onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleCreatePortfolio(); } }}
                  />
                  <Button type="button" size="sm" onClick={handleCreatePortfolio} disabled={creatingPortfolio || !newPortfolioName.trim()} className="gap-1">
                    {creatingPortfolio ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                    Criar
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => { setShowNewPortfolio(false); setNewPortfolioName(''); }}>
                    Cancelar
                  </Button>
                </div>
              )}
              {errors.portfolio_id && <p className="text-xs text-destructive">{errors.portfolio_id}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Prioridade</Label>
                <Select value={form.priority} onValueChange={v => updateField('priority', v)}>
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
                <Label>Operador responsável</Label>
                <Select value={form.assigned_to} onValueChange={v => updateField('assigned_to', v)}>
                  <SelectTrigger><SelectValue placeholder="Opcional" /></SelectTrigger>
                  <SelectContent>{operators.map(o => <SelectItem key={o.id} value={o.id}>{o.full_name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Tags</Label>
              <div className="flex gap-2">
                <Input
                  value={tagInput}
                  onChange={e => setTagInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addTag(); } }}
                  placeholder="Digite e pressione Enter"
                  maxLength={50}
                />
                <Button type="button" variant="outline" size="sm" onClick={addTag} disabled={!tagInput.trim()}>Adicionar</Button>
              </div>
              {tagChips.length > 0 && (
                <div className="flex gap-1 flex-wrap mt-1">
                  {tagChips.map(tag => (
                    <Badge key={tag} variant="secondary" className="gap-1 text-xs">
                      {tag}
                      <button type="button" onClick={() => removeTag(tag)} className="hover:text-destructive"><X className="h-3 w-3" /></button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="debtor-notes">Observações internas</Label>
              <Textarea id="debtor-notes" value={form.notes} onChange={e => updateField('notes', e.target.value)} placeholder="Observações..." rows={3} maxLength={2000} />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSave} disabled={saving || !canSave} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? 'Salvando...' : 'Salvar Devedor'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
