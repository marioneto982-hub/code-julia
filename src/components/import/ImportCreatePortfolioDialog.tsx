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
import { Plus } from 'lucide-react';

type ImportPortfolioOption = { id: string; name: string };

const EMPTY = {
  name: '',
  store_name: '',
  cnpj: '',
  juros_diario: '0.1',
  carencia_dias: '2',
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

  function setField<K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function reset() {
    setForm(EMPTY);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!tenantId) {
      toast({
        title: 'Sessão incompleta',
        description: 'Não foi possível identificar o tenant.',
        variant: 'destructive',
      });
      return;
    }
    const name = form.name.trim();
    if (!name) {
      toast({ title: 'Nome obrigatório', description: 'Informe o nome da carteira.', variant: 'destructive' });
      return;
    }
    if (isDuplicateName(name, existingPortfolios)) {
      toast({
        title: 'Carteira já existe',
        description: 'Já existe uma carteira com o mesmo nome neste escritório.',
        variant: 'destructive',
      });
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

    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('client_portfolios')
        .insert({
          tenant_id: tenantId,
          name,
          store_name: form.store_name.trim() || null,
          cnpj: cnpjDigits.length ? cnpjDigits : null,
          juros_diario: juros,
          carencia_dias: carencia,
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
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Nova carteira de cliente</DialogTitle>
          </DialogHeader>
          <form id="import-create-portfolio-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="icp-name">Nome da carteira *</Label>
              <Input
                id="icp-name"
                value={form.name}
                onChange={(e) => setField('name', e.target.value)}
                placeholder="Ex.: Carteira Loja Centro"
                autoComplete="off"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="icp-store">Nome da loja / descrição</Label>
              <Input
                id="icp-store"
                value={form.store_name}
                onChange={(e) => setField('store_name', e.target.value)}
                placeholder="Razão social ou nome fantasia"
                autoComplete="off"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="icp-cnpj">CNPJ</Label>
              <Input
                id="icp-cnpj"
                value={form.cnpj}
                onChange={(e) => setField('cnpj', e.target.value)}
                placeholder="Opcional"
                autoComplete="off"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="icp-juros">Juros diário (%)</Label>
                <Input
                  id="icp-juros"
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.juros_diario}
                  onChange={(e) => setField('juros_diario', e.target.value)}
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
                  onChange={(e) => setField('carencia_dias', e.target.value)}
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
