import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { validateCNPJ } from '@/lib/import-utils';
import { useCNPJLookup } from '@/hooks/useCNPJLookup';
import { formatCnpjMaskedInput } from '@/lib/cnpj-format';
import { Plus } from 'lucide-react';

type ImportPortfolioOption = { id: string; name: string };

const EMPTY = {
  name: '',
  cnpj: '',
  store_name: '',
  address_street: '',
  address_number: '',
  address_district: '',
  address_postal_code: '',
  city: '',
  state: '',
  juros_diario: '0.1',
  carencia_dias: '2',
  multa_percentual: '0',
};

function normalizeName(s: string) {
  return s.trim().toLowerCase();
}

function isDuplicateName(name: string, existing: ImportPortfolioOption[]) {
  const n = normalizeName(name);
  if (!n) return false;
  return existing.some((p) => normalizeName(p.name) === n);
}

interface ImportCreatePortfolioDialogProps {
  tenantId: string | null;
  existingPortfolios: ImportPortfolioOption[];
  onCreated?: (portfolio: ImportPortfolioOption) => void;
}

export function ImportCreatePortfolioDialog({
  tenantId,
  existingPortfolios,
  onCreated,
}: ImportCreatePortfolioDialogProps) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const cnpjLookup = useCNPJLookup();

  function set<K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function handleCNPJLookup() {
    const data = await cnpjLookup.lookup(form.cnpj);
    if (!data) return;
    setForm(f => ({
      ...f,
      store_name: data.razao_social || f.store_name,
      address_street: data.logradouro || f.address_street,
      address_number: data.numero || f.address_number,
      address_district: data.bairro || f.address_district,
      address_postal_code: data.cep.length === 8 ? `${data.cep.slice(0, 5)}-${data.cep.slice(5)}` : data.cep || f.address_postal_code,
      city: data.municipio || f.city,
      state: data.uf || f.state,
    }));
    toast({ title: 'CNPJ encontrado', description: data.razao_social });
  }

  function reset() {
    setForm(EMPTY);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!tenantId) {
      toast({ title: 'Sessão incompleta', description: 'Não foi possível identificar o tenant.', variant: 'destructive' });
      return;
    }
    const name = form.name.trim();
    if (!name) {
      toast({ title: 'Nome obrigatório', description: 'Informe o nome da carteira.', variant: 'destructive' });
      return;
    }
    if (isDuplicateName(name, existingPortfolios)) {
      toast({ title: 'Carteira já existe', description: 'Já existe uma carteira com o mesmo nome neste escritório.', variant: 'destructive' });
      return;
    }
    const cnpjDigits = form.cnpj.replace(/\D/g, '');
    if (cnpjDigits.length > 0 && cnpjDigits.length !== 14) {
      toast({ title: 'CNPJ inválido', description: 'Informe 14 dígitos ou deixe em branco.', variant: 'destructive' });
      return;
    }
    if (cnpjDigits.length === 14 && !validateCNPJ(cnpjDigits)) {
      toast({ title: 'CNPJ inválido', description: 'Dígitos verificadores não conferem.', variant: 'destructive' });
      return;
    }
    const juros = parseFloat(form.juros_diario.replace(',', '.'));
    if (!Number.isFinite(juros) || juros < 0) {
      toast({ title: 'Juros diário inválido', variant: 'destructive' });
      return;
    }
    const carencia = parseInt(form.carencia_dias, 10);
    if (!Number.isFinite(carencia) || carencia < 0) {
      toast({ title: 'Carência inválida', variant: 'destructive' });
      return;
    }
    const multa = parseFloat(form.multa_percentual.replace(',', '.'));
    if (!Number.isFinite(multa) || multa < 0) {
      toast({ title: 'Multa inválida', variant: 'destructive' });
      return;
    }
    const cepDigits = form.address_postal_code.replace(/\D/g, '');

    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('client_portfolios')
        .insert({
          tenant_id: tenantId,
          name,
          store_name: form.store_name.trim() || null,
          cnpj: cnpjDigits.length ? cnpjDigits : null,
          address_street: form.address_street.trim() || null,
          address_number: form.address_number.trim() || null,
          address_district: form.address_district.trim() || null,
          address_postal_code: cepDigits.length === 8 ? cepDigits : null,
          city: form.city.trim() || null,
          state: form.state.trim().toUpperCase().slice(0, 2) || null,
          juros_diario: juros,
          carencia_dias: carencia,
          multa_percentual: multa,
          status: 'ativa',
        })
        .select('id, name')
        .single();

      if (error) {
        const msg = error.message?.includes('duplicate') || error.code === '23505'
          ? 'Já existe uma carteira com estes dados.'
          : error.message;
        throw new Error(msg ?? 'Falha ao criar carteira');
      }
      if (!data) throw new Error('Resposta vazia ao criar carteira');

      await queryClient.invalidateQueries({ queryKey: ['client_portfolios'] });
      onCreated?.({ id: data.id, name: data.name });
      toast({ title: 'Carteira criada', description: data.name });
      reset();
      setOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast({ title: 'Erro ao criar carteira', description: msg, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="shrink-0 gap-1"
        disabled={!tenantId}
        onClick={() => setOpen(true)}
      >
        <Plus className="h-4 w-4" />
        Criar Novo
      </Button>
      <Dialog
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) reset();
        }}
      >
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nova carteira de cliente</DialogTitle>
          </DialogHeader>
          <form id="import-create-portfolio-form" onSubmit={handleSubmit} className="space-y-4">
            <p className="text-xs text-muted-foreground">
              Preencha o credor por completo; esses dados entram automaticamente no termo de confissão de dívida.
            </p>

            {/* Nome da carteira */}
            <div className="space-y-1">
              <Label htmlFor="icp-name">Nome da carteira (operacional) *</Label>
              <Input
                id="icp-name"
                value={form.name}
                onChange={(e) => set('name', e.target.value)}
                placeholder="Ex.: A Econômica Iturama Q2/2026"
                autoComplete="off"
              />
            </div>

            {/* CNPJ + Buscar */}
            <div className="space-y-1">
              <Label htmlFor="icp-cnpj">CNPJ</Label>
              <div className="flex gap-2">
                <Input
                  id="icp-cnpj"
                  inputMode="numeric"
                  value={form.cnpj}
                  onChange={(e) => set('cnpj', formatCnpjMaskedInput(e.target.value))}
                  placeholder="00.000.000/0001-00"
                  autoComplete="off"
                  className="flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={cnpjLookup.loading || form.cnpj.replace(/\D/g, '').length !== 14}
                  onClick={handleCNPJLookup}
                  className="shrink-0"
                >
                  {cnpjLookup.loading ? 'Buscando...' : 'Buscar'}
                </Button>
              </div>
              {cnpjLookup.error && (
                <p className="text-xs text-destructive">{cnpjLookup.error}</p>
              )}
            </div>

            {/* Razão Social */}
            <div className="space-y-1">
              <Label htmlFor="icp-store">Razão Social (credor no contrato)</Label>
              <Input
                id="icp-store"
                value={form.store_name}
                onChange={(e) => set('store_name', e.target.value)}
                placeholder="Preenchido automaticamente pelo CNPJ"
                autoComplete="off"
              />
            </div>

            {/* Endereço */}
            <div className="grid grid-cols-4 gap-3">
              <div className="col-span-3 space-y-1">
                <Label htmlFor="icp-street">Logradouro</Label>
                <Input
                  id="icp-street"
                  value={form.address_street}
                  onChange={(e) => set('address_street', e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="icp-num">Nº</Label>
                <Input
                  id="icp-num"
                  value={form.address_number}
                  onChange={(e) => set('address_number', e.target.value)}
                />
              </div>

              <div className="col-span-2 space-y-1">
                <Label htmlFor="icp-district">Bairro</Label>
                <Input
                  id="icp-district"
                  value={form.address_district}
                  onChange={(e) => set('address_district', e.target.value)}
                />
              </div>
              <div className="col-span-2 space-y-1">
                <Label htmlFor="icp-cep">CEP</Label>
                <Input
                  id="icp-cep"
                  inputMode="numeric"
                  value={form.address_postal_code}
                  onChange={(e) => {
                    const d = e.target.value.replace(/\D/g, '').slice(0, 8);
                    set('address_postal_code', d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`);
                  }}
                  placeholder="00000-000"
                />
              </div>

              <div className="col-span-2 space-y-1">
                <Label htmlFor="icp-city">Município</Label>
                <Input
                  id="icp-city"
                  value={form.city}
                  onChange={(e) => set('city', e.target.value)}
                />
              </div>
              <div className="col-span-2 space-y-1">
                <Label htmlFor="icp-uf">UF</Label>
                <Input
                  id="icp-uf"
                  value={form.state}
                  onChange={(e) => set('state', e.target.value.toUpperCase().slice(0, 2))}
                  placeholder="SP"
                  maxLength={2}
                />
              </div>
            </div>

            {/* Configuração de juros */}
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="icp-juros">Juros diário (%)</Label>
                <Input
                  id="icp-juros"
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.juros_diario}
                  onChange={(e) => set('juros_diario', e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="icp-carencia">Carência (dias)</Label>
                <Input
                  id="icp-carencia"
                  type="number"
                  min={0}
                  step={1}
                  value={form.carencia_dias}
                  onChange={(e) => set('carencia_dias', e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="icp-multa">Multa (%)</Label>
                <Input
                  id="icp-multa"
                  type="number"
                  min={0}
                  step={0.01}
                  value={form.multa_percentual}
                  onChange={(e) => set('multa_percentual', e.target.value)}
                />
              </div>
            </div>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="import-create-portfolio-form" disabled={saving}>
              {saving ? 'Salvando...' : 'Criar e usar na importação'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
