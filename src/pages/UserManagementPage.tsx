import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Search, UserPlus, MoreHorizontal, Shield, Ban, RefreshCw } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ROLE_LABELS, type AppRole } from '@/lib/permissions';

const mockUsers = [
  { id: '1', name: 'Admin RecuperaCRM', email: 'admin@recuperacrm.com', role: 'super_admin' as AppRole, status: 'active', lastAccess: '2026-03-26T10:00:00', portfolios: ['Todas'] },
  { id: '2', name: 'Fernanda Costa', email: 'fernanda@recuperacrm.com', role: 'supervisor' as AppRole, status: 'active', lastAccess: '2026-03-26T09:45:00', portfolios: ['Banco Nacional Q1', 'Crédito Fácil'] },
  { id: '3', name: 'Ricardo Alves', email: 'ricardo@recuperacrm.com', role: 'operator' as AppRole, status: 'active', lastAccess: '2026-03-25T16:30:00', portfolios: ['Banco Nacional Q1'] },
  { id: '4', name: 'Juliana Mendes', email: 'juliana@recuperacrm.com', role: 'operator' as AppRole, status: 'active', lastAccess: '2026-03-26T08:15:00', portfolios: ['Crédito Fácil'] },
  { id: '5', name: 'Dr. Paulo Rocha', email: 'paulo@recuperacrm.com', role: 'auditor' as AppRole, status: 'active', lastAccess: '2026-03-24T14:00:00', portfolios: ['Todas'] },
  { id: '6', name: 'Marcos Silva', email: 'marcos@recuperacrm.com', role: 'operator' as AppRole, status: 'invited', lastAccess: null, portfolios: [] },
  { id: '7', name: 'Ana Pereira', email: 'ana@recuperacrm.com', role: 'readonly' as AppRole, status: 'suspended', lastAccess: '2026-03-10T11:00:00', portfolios: [] },
];

const statusConfig: Record<string, { label: string; cls: string }> = {
  active: { label: 'Ativo', cls: 'status-success' },
  invited: { label: 'Convidado', cls: 'status-warning' },
  suspended: { label: 'Suspenso', cls: 'status-danger' },
};

export default function UserManagementPage() {
  const [search, setSearch] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);

  const filtered = mockUsers.filter(u =>
    u.name.toLowerCase().includes(search.toLowerCase()) ||
    u.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Gestão de Usuários</h1>
            <p className="text-sm text-muted-foreground mt-1">{mockUsers.length} usuários cadastrados</p>
          </div>
          <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-2"><UserPlus className="h-4 w-4" /> Convidar Usuário</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Convidar Novo Usuário</DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-2">
                <div className="space-y-2">
                  <Label className="text-xs">Nome completo</Label>
                  <Input placeholder="Nome do usuário" />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">E-mail</Label>
                  <Input type="email" placeholder="email@empresa.com" />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Perfil</Label>
                  <Select defaultValue="operator">
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(ROLE_LABELS).map(([key, label]) => (
                        <SelectItem key={key} value={key}>{label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <p className="text-[10px] text-muted-foreground">O convite expira em 72 horas. O usuário receberá um e-mail para definir sua senha.</p>
                <Button className="w-full gap-2" onClick={() => setInviteOpen(false)}>
                  <UserPlus className="h-4 w-4" /> Enviar Convite
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Buscar por nome ou e-mail..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>

        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Usuário</th>
                    <th>Perfil</th>
                    <th>Status</th>
                    <th>Último Acesso</th>
                    <th>Carteiras</th>
                    <th className="w-12"></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(u => {
                    const sc = statusConfig[u.status];
                    return (
                      <tr key={u.id}>
                        <td>
                          <div>
                            <p className="font-medium text-sm">{u.name}</p>
                            <p className="text-xs text-muted-foreground">{u.email}</p>
                          </div>
                        </td>
                        <td>
                          <span className={`status-badge ${u.role === 'super_admin' ? 'status-danger' : u.role === 'tenant_admin' ? 'status-warning' : u.role === 'supervisor' ? 'status-info' : u.role === 'operator' ? 'status-success' : u.role === 'auditor' ? 'status-pending' : 'status-neutral'}`}>
                            <Shield className="h-3 w-3" />
                            {ROLE_LABELS[u.role]}
                          </span>
                        </td>
                        <td><span className={`status-badge ${sc.cls}`}>{sc.label}</span></td>
                        <td className="text-sm text-muted-foreground">
                          {u.lastAccess ? new Date(u.lastAccess).toLocaleString('pt-BR') : '—'}
                        </td>
                        <td>
                          <div className="flex gap-1 flex-wrap">
                            {u.portfolios.length > 0 ? u.portfolios.map(p => (
                              <Badge key={p} variant="secondary" className="text-[10px]">{p}</Badge>
                            )) : <span className="text-xs text-muted-foreground">—</span>}
                          </div>
                        </td>
                        <td>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem>Editar</DropdownMenuItem>
                              {u.status === 'active' && <DropdownMenuItem className="text-destructive"><Ban className="h-3.5 w-3.5 mr-2" />Suspender</DropdownMenuItem>}
                              {u.status === 'suspended' && <DropdownMenuItem><RefreshCw className="h-3.5 w-3.5 mr-2" />Reativar</DropdownMenuItem>}
                              {u.status === 'invited' && <DropdownMenuItem className="text-destructive">Revogar Convite</DropdownMenuItem>}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
