import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { UserCheck, Users, Bot } from 'lucide-react';
import { mockCases } from '@/lib/mock-data';
import { SensitiveData } from '@/components/auth/SensitiveData';

export default function CaseAssignmentPage() {
  const [selected, setSelected] = useState<string[]>([]);

  const toggleSelect = (id: string) => {
    setSelected(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Atribuição de Casos</h1>
            <p className="text-sm text-muted-foreground mt-1">Atribua ou reatribua casos a operadores</p>
          </div>
          {selected.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">{selected.length} selecionado(s)</span>
              <Select>
                <SelectTrigger className="w-48 h-9">
                  <SelectValue placeholder="Atribuir a..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ricardo">Ricardo Alves</SelectItem>
                  <SelectItem value="juliana">Juliana Mendes</SelectItem>
                  <SelectItem value="fernanda">Fernanda Costa</SelectItem>
                </SelectContent>
              </Select>
              <Button size="sm" className="gap-1.5"><UserCheck className="h-4 w-4" /> Atribuir</Button>
            </div>
          )}
        </div>

        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="w-10"></th>
                    <th>Devedor</th>
                    <th>Carteira</th>
                    <th>Valor</th>
                    <th>Estágio</th>
                    <th>Responsável Atual</th>
                    <th>Prioridade</th>
                  </tr>
                </thead>
                <tbody>
                  {mockCases.map(c => (
                    <tr key={c.id}>
                      <td>
                        <Checkbox
                          checked={selected.includes(c.id)}
                          onCheckedChange={() => toggleSelect(c.id)}
                        />
                      </td>
                      <td>
                        <div>
                          <p className="font-medium text-sm">{c.debtorName}</p>
                          <SensitiveData value={c.debtorDocument} type={c.debtorDocument.length > 14 ? 'cnpj' : 'cpf'} className="text-xs text-muted-foreground" />
                        </div>
                      </td>
                      <td className="text-sm">{c.portfolioName}</td>
                      <td className="text-sm font-medium">{c.totalDebt.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                      <td>
                        <span className={`status-badge ${c.stage === 'em_negociacao' ? 'status-pending' : c.stage === 'acordo' ? 'status-success' : c.stage === 'juridico' ? 'status-danger' : 'status-info'}`}>
                          {c.stage.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          {c.assignedType === 'ai' ? <Bot className="h-3.5 w-3.5 text-status-pending" /> : <UserCheck className="h-3.5 w-3.5 text-muted-foreground" />}
                          <span className="text-sm">{c.assignedTo}</span>
                        </div>
                      </td>
                      <td>
                        <span className={`status-badge ${c.priority === 'alta' ? 'status-danger' : c.priority === 'media' ? 'status-warning' : 'status-neutral'}`}>
                          {c.priority}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
