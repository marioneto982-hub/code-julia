import { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { validateDocument, normalizePhone } from '@/lib/import-utils';
import { User, Phone, Mail, MapPin, DollarSign, FileText, Settings, CheckCircle, AlertTriangle, Loader2, ExternalLink } from 'lucide-react';

function formatCpfCnpj(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length <= 11) {
    return digits
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return digits
    .replace(/(\d{2})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1.$2')
    .replace(/(\d{3})(\d)/, '$1/$2')
    .replace(/(\d{4})(\d{1,2})$/, '$1-$2');
}

function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length <= 10) {
    return digits.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
  }
  return digits.replace(/(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
}

function formatMoney(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  const num = parseInt(digits) / 100;
  return num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function parseMoney(formatted: string): number {
  if (!formatted) return 0;
  return parseFloat(formatted.replace(/\./g, '').replace(',', '.')) || 0;
}

interface FormData {
  name: string;
  cpf_cnpj: string;
  phone_primary: string;
  phone_secondary: string;
  email: string;
  address_street: string;
  address_city: string;
  address_state: string;
  address_zip: string;
  original_value: string;
  current_value: string;
  due_date: string;
  contract_number: string;
  debt_origin: string;
  notes: string;
  portfolio_id: string;
  priority: string;
  assigned_to: string;
  tags: string;
}

const initialForm: FormData = {
  name: '', cpf_cnpj: '', phone_primary: '', phone_secondary: '',
  email: '', address_street: '', address_city: '', address_state: '', address_zip: '',
  original_value: '', current_value: '', due_date: '', contract_number: '',
  debt_origin: '', notes: '', portfolio_id: '', priority: 'media',
  assigned_to: '', tags: '',
};

const UF_OPTIONS = ['AC','AL','AM','AP','BA','CE','DF','ES','GO','MA','MG','MS','MT','PA','PB','PE','PI','PR','RJ','RN','RO','RR','RS','SC','SE','SP','TO'];

export default function ManualCasePage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, tenantId } = useAuth();

  const [form, setForm] = useState<FormData>(initialForm);
  const [docValidation, setDocValidation] = useState<{ valid: boolean; type: 'cpf' | 'cnpj' | null; checked: boolean }>({ valid: false, type: null, checked: false });
  const [duplicateDebtor, setDuplicateDebtor] = useState<{ id: string; name: string; caseId?: string } | null>(null);
  const [showDuplicateDialog, setShowDuplicateDialog] = useState(false);
  const [saving, setSaving] = useState(false);
  const [portfolios, setPortfolios] = useState<{ id: string; name: string }[]>([]);
  const [operators, setOperators] = useState<{ id: string; name: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!tenantId) return;
    supabase.from('client_portfolios').select('id, name').eq('tenant_id', tenantId).neq('status', 'arquivada').order('name').then(({ data }) => {
      if (data) setPortfolios(data);
    });
    supabase.from('profiles').select('user_id, full_name').eq('tenant_id', tenantId).eq('is_active', true).order('full_name').then(({ data }) => {
      if (data) setOperators(data.map(p => ({ id: p.user_id, name: p.full_name || p.user_id })));
    });
  }, [tenantId]);

  const updateField = useCallback((field: keyof FormData, value: string) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setErrors(prev => { const n = { ...prev }; delete n[field]; return n; });
  }, []);

  const handleDocChange = useCallback((raw: string) => {
    const formatted = formatCpfCnpj(raw);
    updateField('cpf_cnpj', formatted);
    const cleaned = raw.replace(/\D/g, '');
    if (cleaned.length === 11 || cleaned.length === 14) {
      const result = validateDocument(cleaned);
      setDocValidation({ valid: result.valid, type: result.type, checked: true });
      if (result.valid && tenantId) {
        supabase.from('debtors').select('id, name').eq('document_number', result.cleaned).eq('tenant_id', tenantId).maybeSingle().then(({ data }) => {
          if (data) {
            supabase.from('collection_cases').select('id').eq('debtor_id', data.id).eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(1).maybeSingle().then(({ data: caseData }) => {
              setDuplicateDebtor({ id: data.id, name: data.name, caseId: caseData?.id });
            });
          } else {
            setDuplicateDebtor(null);
          }
        });
      }
    } else {
      setDocValidation({ valid: false, type: null, checked: false });
      setDuplicateDebtor(null);
    }
  }, [updateField, tenantId]);

  const validate = useCallback((): boolean => {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Nome é obrigatório';
    if (!form.cpf_cnpj.trim()) errs.cpf_cnpj = 'CPF/CNPJ é obrigatório';
    else if (!docValidation.valid) errs.cpf_cnpj = 'CPF/CNPJ inválido';
    if (!form.phone_primary.trim()) errs.phone_primary = 'Telefone é obrigatório';
    else {
      const ph = normalizePhone(form.phone_primary.replace(/\D/g, ''));
      if (!ph.valid) errs.phone_primary = 'Telefone inválido (DDD + número)';
    }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'E-mail inválido';
    if (!form.original_value.trim()) errs.original_value = 'Valor original é obrigatório';
    else if (parseMoney(form.original_value) <= 0) errs.original_value = 'Valor deve ser maior que zero';
    if (!form.current_value.trim()) errs.current_value = 'Valor atual é obrigatório';
    else if (parseMoney(form.current_value) <= 0) errs.current_value = 'Valor deve ser maior que zero';
    if (!form.due_date) errs.due_date = 'Data de vencimento é obrigatória';
    if (!form.portfolio_id) errs.portfolio_id = 'Carteira é obrigatória';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }, [form, docValidation]);

  const handleSave = useCallback(async (forceCreate = false) => {
    if (!validate()) return;
    if (duplicateDebtor && !forceCreate) {
      setShowDuplicateDialog(true);
      return;
    }

    setSaving(true);
    try {
      if (!user || !tenantId) throw new Error('Não autenticado');
      const doc = validateDocument(form.cpf_cnpj.replace(/\D/g, ''));
      const phone1 = normalizePhone(form.phone_primary.replace(/\D/g, ''));
      const phone2 = form.phone_secondary ? normalizePhone(form.phone_secondary.replace(/\D/g, '')) : null;

      let debtorId: string;

      if (duplicateDebtor && forceCreate) {
        debtorId = duplicateDebtor.id;
        await supabase.from('debtors').update({
          name: form.name,
          phone_primary: phone1.normalized,
          ...(phone2?.normalized ? { phone_secondary: phone2.normalized } : {}),
          ...(form.email ? { email: form.email.toLowerCase().trim() } : {}),
          ...(form.address_street ? { address_street: form.address_street } : {}),
          ...(form.address_city ? { address_city: form.address_city } : {}),
          ...(form.address_state ? { address_state: form.address_state } : {}),
          ...(form.address_zip ? { address_zip: form.address_zip.replace(/\D/g, '') } : {}),
        }).eq('id', debtorId);
      } else {
        const { data: newDebtor, error: debErr } = await supabase.from('debtors').insert({
          tenant_id: tenantId,
          name: form.name.trim(),
          document_type: doc.type || 'cpf',
          document_number: doc.cleaned,
          phone_primary: phone1.normalized,
          phone_secondary: phone2?.normalized || null,
          email: form.email ? form.email.toLowerCase().trim() : null,
          address_street: form.address_street || null,
          address_city: form.address_city || null,
          address_state: form.address_state || null,
          address_zip: form.address_zip ? form.address_zip.replace(/\D/g, '') : null,
          tags: form.tags ? form.tags.split(',').map(t => t.trim()).filter(Boolean) : [],
          notes: form.notes || null,
        }).select('id').single();
        if (debErr || !newDebtor) throw new Error(debErr?.message || 'Erro ao criar devedor');
        debtorId = newDebtor.id;
      }

      const originalAmount = parseMoney(form.original_value);
      const totalAmount = parseMoney(form.current_value);

      const { error: debtErr } = await supabase.from('debts').insert({
        tenant_id: tenantId,
        debtor_id: debtorId,
        portfolio_id: form.portfolio_id,
        original_amount: originalAmount,
        total_amount: totalAmount,
        due_date: form.due_date,
        external_reference: form.contract_number || null,
        creditor_name: form.debt_origin || null,
      });
      if (debtErr) throw new Error(debtErr.message);

      const { data: newCase, error: caseErr } = await supabase.from('collection_cases').insert({
        tenant_id: tenantId,
        debtor_id: debtorId,
        portfolio_id: form.portfolio_id,
        total_debt: totalAmount,
        debts_count: 1,
        priority: form.priority || 'media',
        ...(form.assigned_to && form.assigned_to !== '__none__' ? { assigned_to: form.assigned_to, assigned_type: 'human' } : {}),
      }).select('id').single();
      if (caseErr || !newCase) throw new Error(caseErr?.message || 'Erro ao criar caso');

      await supabase.from('audit_logs').insert({
        tenant_id: tenantId,
        entity_type: 'case',
        entity_id: newCase.id,
        action: 'case.created',
        action_description: `Caso criado manualmente para devedor ${form.name.trim()}`,
        user_id: user.id,
        actor_type: 'user',
        source: 'manual_entry',
        criticality: 'medium',
        debtor_id: debtorId,
        debtor_name: form.name.trim(),
      });

      toast({ title: 'Caso criado com sucesso', description: `Caso para ${form.name.trim()} criado.` });
      navigate(`/cases/${newCase.id}`);
    } catch (err: any) {
      console.error('Manual case creation error:', err);
      toast({ title: 'Erro ao criar caso', description: err.message || 'Tente novamente', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }, [validate, duplicateDebtor, user, tenantId, form, toast, navigate]);

  return (
    <AppLayout>
      <div className="space-y-6 max-w-4xl mx-auto">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Novo Caso Manual</h1>
          <p className="text-sm text-muted-foreground mt-1">Cadastre um devedor e crie um caso de cobrança</p>
        </div>

        {/* Debtor Section */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base flex items-center gap-2"><User className="h-4 w-4" /> Dados do Devedor</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="name">Nome completo *</Label>
                <Input id="name" value={form.name} onChange={e => updateField('name', e.target.value)} placeholder="Nome do devedor" maxLength={200} />
                {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="cpf_cnpj">CPF ou CNPJ *</Label>
                <div className="relative">
                  <Input
                    id="cpf_cnpj"
                    value={form.cpf_cnpj}
                    onChange={e => handleDocChange(e.target.value)}
                    placeholder="000.000.000-00"
                    maxLength={18}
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
                {errors.cpf_cnpj && <p className="text-xs text-destructive">{errors.cpf_cnpj}</p>}
                {docValidation.checked && docValidation.valid && docValidation.type && (
                  <Badge variant="outline" className="text-xs">{docValidation.type.toUpperCase()} válido</Badge>
                )}
                {duplicateDebtor && (
                  <Alert className="mt-2">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription className="text-xs">
                      Devedor <strong>{duplicateDebtor.name}</strong> já cadastrado.
                      {duplicateDebtor.caseId && (
                        <Link to={`/cases/${duplicateDebtor.caseId}`} className="ml-1 text-primary underline inline-flex items-center gap-1">
                          Ver caso <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            </div>

            <Separator />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="phone_primary" className="flex items-center gap-1"><Phone className="h-3 w-3" /> Telefone principal *</Label>
                <Input id="phone_primary" value={form.phone_primary} onChange={e => updateField('phone_primary', formatPhone(e.target.value))} placeholder="(11) 99999-9999" maxLength={15} />
                {errors.phone_primary && <p className="text-xs text-destructive">{errors.phone_primary}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone_secondary">Telefone secundário</Label>
                <Input id="phone_secondary" value={form.phone_secondary} onChange={e => updateField('phone_secondary', formatPhone(e.target.value))} placeholder="(11) 99999-9999" maxLength={15} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email" className="flex items-center gap-1"><Mail className="h-3 w-3" /> E-mail</Label>
              <Input id="email" type="email" value={form.email} onChange={e => updateField('email', e.target.value)} placeholder="email@exemplo.com" maxLength={255} />
              {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
            </div>

            <Separator />
            <div className="space-y-2">
              <Label className="flex items-center gap-1"><MapPin className="h-3 w-3" /> Endereço (opcional)</Label>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2 space-y-2">
                <Input value={form.address_street} onChange={e => updateField('address_street', e.target.value)} placeholder="Rua, número, complemento" maxLength={300} />
              </div>
              <Input value={form.address_city} onChange={e => updateField('address_city', e.target.value)} placeholder="Cidade" maxLength={100} />
              <div className="grid grid-cols-2 gap-4">
                <Select value={form.address_state} onValueChange={v => updateField('address_state', v)}>
                  <SelectTrigger><SelectValue placeholder="UF" /></SelectTrigger>
                  <SelectContent>{UF_OPTIONS.map(uf => <SelectItem key={uf} value={uf}>{uf}</SelectItem>)}</SelectContent>
                </Select>
                <Input value={form.address_zip} onChange={e => updateField('address_zip', e.target.value.replace(/\D/g, '').replace(/(\d{5})(\d)/, '$1-$2'))} placeholder="CEP" maxLength={9} />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Debt Section */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base flex items-center gap-2"><DollarSign className="h-4 w-4" /> Dados da Dívida</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="original_value">Valor original (R$) *</Label>
                <Input id="original_value" value={form.original_value} onChange={e => {
                  const v = formatMoney(e.target.value);
                  updateField('original_value', v);
                  if (!form.current_value) updateField('current_value', v);
                }} placeholder="0,00" maxLength={20} />
                {errors.original_value && <p className="text-xs text-destructive">{errors.original_value}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="current_value">Valor atual (R$) *</Label>
                <Input id="current_value" value={form.current_value} onChange={e => updateField('current_value', formatMoney(e.target.value))} placeholder="0,00" maxLength={20} />
                {errors.current_value && <p className="text-xs text-destructive">{errors.current_value}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="due_date">Data de vencimento *</Label>
                <Input id="due_date" type="date" value={form.due_date} onChange={e => updateField('due_date', e.target.value)} />
                {errors.due_date && <p className="text-xs text-destructive">{errors.due_date}</p>}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="contract_number" className="flex items-center gap-1"><FileText className="h-3 w-3" /> Nº do contrato</Label>
                <Input id="contract_number" value={form.contract_number} onChange={e => updateField('contract_number', e.target.value)} placeholder="Número do contrato" maxLength={100} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="debt_origin">Origem da dívida</Label>
                <Select value={form.debt_origin} onValueChange={v => updateField('debt_origin', v)}>
                  <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="emprestimo">Empréstimo</SelectItem>
                    <SelectItem value="cartao">Cartão de Crédito</SelectItem>
                    <SelectItem value="servico">Serviço</SelectItem>
                    <SelectItem value="financiamento">Financiamento</SelectItem>
                    <SelectItem value="cheque">Cheque</SelectItem>
                    <SelectItem value="outro">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">Observações</Label>
              <Textarea id="notes" value={form.notes} onChange={e => updateField('notes', e.target.value)} placeholder="Observações sobre a dívida..." rows={3} maxLength={2000} />
            </div>
          </CardContent>
        </Card>

        {/* Case Config Section */}
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base flex items-center gap-2"><Settings className="h-4 w-4" /> Configuração do Caso</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="portfolio_id">Carteira de destino *</Label>
                <Select value={form.portfolio_id} onValueChange={v => updateField('portfolio_id', v)}>
                  <SelectTrigger><SelectValue placeholder="Selecione uma carteira" /></SelectTrigger>
                  <SelectContent>
                    {portfolios.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {errors.portfolio_id && <p className="text-xs text-destructive">{errors.portfolio_id}</p>}
                {portfolios.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma carteira cadastrada</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="priority">Prioridade</Label>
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
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="assigned_to">Operador responsável</Label>
                <Select value={form.assigned_to} onValueChange={v => updateField('assigned_to', v)}>
                  <SelectTrigger><SelectValue placeholder="Atribuição automática" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Nenhum (automático)</SelectItem>
                    {operators.map(o => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="tags">Tags (separadas por vírgula)</Label>
                <Input id="tags" value={form.tags} onChange={e => updateField('tags', e.target.value)} placeholder="tag1, tag2, tag3" maxLength={500} />
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-between pb-8">
          <Button variant="outline" onClick={() => navigate('/cases')}>Cancelar</Button>
          <Button onClick={() => handleSave(false)} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {saving ? 'Salvando...' : 'Criar Caso'}
          </Button>
        </div>
      </div>

      {/* Duplicate Dialog */}
      <Dialog open={showDuplicateDialog} onOpenChange={setShowDuplicateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Devedor já cadastrado</DialogTitle>
            <DialogDescription>
              O CPF/CNPJ informado já pertence a <strong>{duplicateDebtor?.name}</strong>. O que deseja fazer?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            {duplicateDebtor?.caseId && (
              <Button variant="outline" asChild>
                <Link to={`/cases/${duplicateDebtor.caseId}`}>Ver caso existente</Link>
              </Button>
            )}
            <Button variant="outline" onClick={() => setShowDuplicateDialog(false)}>Cancelar</Button>
            <Button onClick={() => { setShowDuplicateDialog(false); handleSave(true); }}>
              Criar mesmo assim
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
