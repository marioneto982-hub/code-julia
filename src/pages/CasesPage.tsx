import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Bot, User, ChevronRight, Search, LayoutGrid, Plus, Upload, Layers } from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { useCasosAgrupados } from '@/hooks/useCaseData';
import { resolveStage, getStageColor, formatCurrency, PIPELINE_STAGES } from '@/lib/case-pipeline';
import { SensitiveData } from '@/components/auth/SensitiveData';
import { Skeleton } from '@/components/ui/skeleton';
import { useState, useMemo, useRef } from 'react';

function formatDoc(cpf: string | null): string {
  if (!cpf) return '—';
  const d = cpf.replace(/\D/g, '');
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
  return cpf;
}

export default function CasesPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounce search to avoid re-fetching on every keystroke
  const handleSearchChange = (value: string) => {
    setSearch(value);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => setDebouncedSearch(value), 350);
  };

  const { data: devedores = [], isLoading, error } = useCasosAgrupados({
    stage: stageFilter !== 'all' ? stageFilter : undefined,
    search: debouncedSearch || undefined,
  });

  const totalValor = useMemo(() => devedores.reduce((sum, d) => sum + (d.valor_total || 0), 0), [devedores]);
  const totalCasos = useMemo(() => devedores.reduce((sum, d) => sum + (d.total_casos || 0), 0), [devedores]);

  return (
    <AppLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Casos de Cobrança</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {isLoading ? 'Carregando…' : (
                <>
                  <span className="font-medium">{devedores.length}</span> devedores
                  {totalCasos > 0 && (
                    <> · <span className="font-medium">{totalCasos.toLocaleString('pt-BR')}</span> parcelas
                    · <span className="font-medium">{formatCurrency(totalValor)}</span> total</>
                  )}
                </>
              )}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/cases/kanban" className="gap-1.5"><LayoutGrid className="h-4 w-4" /> Kanban</Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to="/import/wizard" className="gap-1.5"><Upload className="h-4 w-4" /> Importar</Link>
            </Button>
            <Button size="sm" asChild>
              <Link to="/cases/new" className="gap-1.5"><Plus className="h-4 w-4" /> Novo Caso Manual</Link>
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por nome ou CPF…"
              value={search}
              onChange={e => handleSearchChange(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={stageFilter} onValueChange={setStageFilter}>
            <SelectTrigger className="w-52"><SelectValue placeholder="Estágio" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os estágios</SelectItem>
              {PIPELINE_STAGES.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}
          </div>
        ) : error ? (
          <Card>
            <CardContent className="p-12 text-center text-sm text-destructive">
              Erro ao carregar casos. Tente novamente.
            </CardContent>
          </Card>
        ) : devedores.length === 0 ? (
          <Card>
            <CardContent className="p-12 text-center text-sm text-muted-foreground">
              Nenhum devedor encontrado
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-2">
            {devedores.map(dev => {
              const stage = resolveStage(dev.estagio);
              const score = Math.round(dev.recovery_score ?? 50);
              return (
                <Card
                  key={dev.debtor_id}
                  className="hover:shadow-md transition-shadow cursor-pointer group"
                  onClick={() => navigate(`/debtors/${dev.debtor_id}`)}
                >
                  <CardContent className="p-4">
                    <div className="flex items-center gap-4">
                      {/* Priority bar — baseada no atraso médio */}
                      <div className={`h-10 w-1 rounded-full shrink-0 ${
                        dev.media_atraso > 180 ? 'bg-destructive' :
                        dev.media_atraso > 60 ? 'bg-amber-400' :
                        'bg-muted'
                      }`} />

                      {/* Main info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <h3 className="font-semibold text-sm">{dev.debtor_name || 'Devedor'}</h3>
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium ${getStageColor(stage.color)}`}>
                            {stage.name}
                          </span>
                          {dev.total_casos > 1 && (
                            <Badge variant="secondary" className="text-[10px] h-4 px-1.5 gap-0.5">
                              <Layers className="h-2.5 w-2.5" />
                              {dev.total_casos} parcelas
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          <span><SensitiveData value={formatDoc(dev.cpf)} type="cpf" /></span>
                          {dev.portfolio_name && <span>{dev.portfolio_name}</span>}
                          {dev.media_atraso > 0 && (
                            <span className={dev.media_atraso > 60 ? 'text-destructive font-medium' : ''}>
                              {dev.media_atraso}d atraso médio
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Right side: values + score */}
                      <div className="text-right shrink-0">
                        <p className="font-bold text-sm">{formatCurrency(dev.valor_total || 0)}</p>
                        {dev.valor_atualizado > 0 && dev.valor_atualizado !== dev.valor_total && (
                          <p className="text-xs text-amber-700 font-medium">
                            {formatCurrency(dev.valor_atualizado)} c/ juros
                          </p>
                        )}
                        <div className="flex items-center justify-end gap-1 text-xs text-muted-foreground mt-0.5">
                          <User className="h-3 w-3" />
                          <span>Score: {score}</span>
                        </div>
                      </div>

                      <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors shrink-0" />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppLayout>
  );
}
