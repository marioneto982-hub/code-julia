import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Bot, User, ChevronRight, Search, LayoutGrid, Plus, Upload, AlertTriangle } from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { useCasesList } from '@/hooks/useCaseData';
import { resolveStage, getStageColor, formatCurrency, PIPELINE_STAGES } from '@/lib/case-pipeline';
import { SensitiveData } from '@/components/auth/SensitiveData';
import { Skeleton } from '@/components/ui/skeleton';
import { useState, useMemo } from 'react';

const priorityConfig: Record<string, { label: string; cls: string }> = {
  critical: { label: 'Crítica', cls: 'bg-red-600 text-white' },
  high: { label: 'Alta', cls: 'bg-orange-500 text-white' },
  alta: { label: 'Alta', cls: 'bg-orange-500 text-white' },
  medium: { label: 'Média', cls: 'bg-amber-400 text-amber-900' },
  media: { label: 'Média', cls: 'bg-amber-400 text-amber-900' },
  low: { label: 'Baixa', cls: 'bg-muted text-muted-foreground' },
  baixa: { label: 'Baixa', cls: 'bg-muted text-muted-foreground' },
};

export default function CasesPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');

  const { data: cases = [], isLoading, isError } = useCasesList();

  const filtered = useMemo(() => {
    return cases.filter(c => {
      if (stageFilter !== 'all' && c.stage !== stageFilter) return false;
      if (priorityFilter !== 'all' && c.priority !== priorityFilter) return false;
      if (search) {
        const s = search.toLowerCase();
        const name = c.debtors?.name?.toLowerCase() || '';
        const doc = c.debtors?.document_number || '';
        if (!name.includes(s) && !doc.includes(s) && !c.id.includes(s)) return false;
      }
      return true;
    });
  }, [cases, stageFilter, priorityFilter, search]);

  return (
    <AppLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Casos de Cobrança</h1>
            <p className="text-sm text-muted-foreground mt-1">{filtered.length} casos{cases.length !== filtered.length ? ` de ${cases.length}` : ''}</p>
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
            <Input placeholder="Buscar por nome, CPF ou ID..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={stageFilter} onValueChange={setStageFilter}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Estágio" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os estágios</SelectItem>
              {PIPELINE_STAGES.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="w-36"><SelectValue placeholder="Prioridade" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas</SelectItem>
              <SelectItem value="critical">Crítica</SelectItem>
              <SelectItem value="high">Alta</SelectItem>
              <SelectItem value="medium">Média</SelectItem>
              <SelectItem value="low">Baixa</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-20 w-full" />)}</div>
        ) : isError ? (
          <Card><CardContent className="p-12 text-center text-destructive flex items-center justify-center gap-2">
            <AlertTriangle className="h-4 w-4" /> Erro ao carregar casos. Tente novamente.
          </CardContent></Card>
        ) : filtered.length === 0 ? (
          <Card><CardContent className="p-12 text-center text-sm text-muted-foreground">Nenhum caso encontrado</CardContent></Card>
        ) : (
          <div className="grid gap-2">
            {filtered.map(c => {
              const stage = resolveStage(c.stage);
              const pri = priorityConfig[c.priority || 'medium'] || priorityConfig.medium;
              return (
                <Card key={c.id} className="hover:shadow-md transition-shadow cursor-pointer group" onClick={() => navigate(`/cases/${c.id}`)}>
                  <CardContent className="p-4">
                    <div className="flex items-center gap-4">
                      <div className={`h-10 w-1 rounded-full ${c.priority === 'critical' || c.priority === 'high' || c.priority === 'alta' ? 'bg-destructive' : c.priority === 'medium' || c.priority === 'media' ? 'bg-amber-400' : 'bg-muted'}`} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1 flex-wrap">
                          <h3 className="font-semibold text-sm">{c.debtors?.name || 'Devedor'}</h3>
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium ${getStageColor(stage.color)}`}>{stage.name}</span>
                          <span className={`inline-flex px-1.5 py-0.5 rounded-full text-[10px] font-medium ${pri.cls}`}>{pri.label}</span>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-muted-foreground">
                          <span><SensitiveData value={c.debtors?.document_number || ''} type="cpf" /></span>
                          <span>{c.portfolios?.name || '—'}</span>
                          <span>{c.debts_count || 0} dívida{(c.debts_count || 0) > 1 ? 's' : ''}</span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-bold text-sm">{formatCurrency(c.total_debt || 0)}</p>
                        <div className="flex items-center gap-1 text-xs text-muted-foreground mt-1">
                          {c.assigned_type === 'ai' ? <Bot className="h-3 w-3" /> : <User className="h-3 w-3" />}
                          <span>Score: {c.recovery_score ?? 50}</span>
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
