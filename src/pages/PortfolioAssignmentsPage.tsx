import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Users, UserPlus, AlertTriangle, Briefcase } from 'lucide-react';

const mockPortfolios = [
  { id: 'p1', name: 'Carteira Banco Nacional Q1', company: 'Banco Nacional', cases: 127, supervisor: 'Fernanda Costa', operators: ['Ricardo Alves', 'Juliana Mendes'], status: 'ativa' },
  { id: 'p2', name: 'Carteira Crédito Fácil', company: 'Financeira Crédito Fácil', cases: 84, supervisor: 'Fernanda Costa', operators: ['Juliana Mendes'], status: 'ativa' },
  { id: 'p3', name: 'Carteira Leasing Corp', company: 'Leasing Corp', cases: 45, supervisor: null, operators: [], status: 'ativa' },
  { id: 'p4', name: 'Carteira Indústria Nacional', company: 'Indústria Nacional', cases: 32, supervisor: null, operators: [], status: 'ativa' },
  { id: 'p5', name: 'Carteira Telecom Plus', company: 'Telecom Plus', cases: 56, supervisor: 'Fernanda Costa', operators: ['Ricardo Alves'], status: 'ativa' },
];

export default function PortfolioAssignmentsPage() {
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Carteiras e Responsáveis</h1>
          <p className="text-sm text-muted-foreground mt-1">Atribuição de supervisores e operadores por carteira</p>
        </div>

        <div className="grid gap-4">
          {mockPortfolios.map(p => {
            const hasWarning = !p.supervisor || p.operators.length === 0;
            return (
              <Card key={p.id} className={hasWarning ? 'border-status-warning/30' : ''}>
                <CardContent className="p-5">
                  <div className="flex items-start justify-between">
                    <div className="space-y-2 flex-1">
                      <div className="flex items-center gap-2">
                        <Briefcase className="h-4 w-4 text-muted-foreground" />
                        <h3 className="font-semibold text-sm">{p.name}</h3>
                        {hasWarning && <AlertTriangle className="h-3.5 w-3.5 text-status-warning" />}
                      </div>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        <span>Empresa: {p.company}</span>
                        <span>{p.cases} casos</span>
                      </div>

                      <div className="grid grid-cols-2 gap-4 mt-3">
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Supervisor</p>
                          {p.supervisor ? (
                            <Badge variant="outline" className="text-xs">{p.supervisor}</Badge>
                          ) : (
                            <span className="text-xs text-status-warning">Não atribuído</span>
                          )}
                        </div>
                        <div>
                          <p className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">Operadores</p>
                          {p.operators.length > 0 ? (
                            <div className="flex gap-1 flex-wrap">
                              {p.operators.map(op => (
                                <Badge key={op} variant="secondary" className="text-[10px]">{op}</Badge>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-status-warning">Nenhum operador</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <Button variant="outline" size="sm" className="gap-1.5 shrink-0">
                      <Users className="h-3.5 w-3.5" /> Gerenciar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    </AppLayout>
  );
}
