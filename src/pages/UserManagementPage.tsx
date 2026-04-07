import { useMemo, useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Search, UserPlus, MoreHorizontal, Shield, Ban, RefreshCw, AlertTriangle } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ROLE_COLORS, ROLE_LABELS, type AppRole } from '@/lib/permissions';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

type UserRow = {
  id: string;
  user_id: string;
  name: string;
  role: AppRole | null;
  status: 'active' | 'suspended' | 'inactive';
  lastAccess: string | null;
  activeCases: number;
};

const statusConfig: Record<UserRow['status'], { label: string; cls: string }> = {
  active: { label: 'Ativo', cls: 'status-success' },
  inactive: { label: 'Inativo', cls: 'status-warning' },
  suspended: { label: 'Suspenso', cls: 'status-danger' },
};

export default function UserManagementPage() {
  const { tenantId } = useAuth();
  const [search, setSearch] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['user-management', tenantId],
    enabled: Boolean(tenantId),
    queryFn: async (): Promise<UserRow[]> => {
      if (!tenantId) throw new Error('Tenant não identificado');

      const [profilesRes, rolesRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, user_id, full_name, is_active, suspended_at, last_login_at, last_active_at, current_active_cases')
          .eq('tenant_id', tenantId)
          .order('full_name', { ascending: true }),
        supabase
          .from('user_roles')
          .select('user_id, role')
          .eq('tenant_id', tenantId),
      ]);

      if (profilesRes.error) throw profilesRes.error;
      if (rolesRes.error) throw rolesRes.error;

      const roleMap = new Map((rolesRes.data ?? []).map((role) => [role.user_id, role.role as AppRole]));

      return (profilesRes.data ?? []).map((profile) => ({
        id: profile.id,
        user_id: profile.user_id,
        name: profile.full_name || 'Usuário sem nome',
        role: roleMap.get(profile.user_id) ?? null,
        status: profile.suspended_at ? 'suspended' : profile.is_active ? 'active' : 'inactive',
        lastAccess: profile.last_login_at || profile.last_active_at,
        activeCases: profile.current_active_cases ?? 0,
      }));
    },
  });

  const filtered = useMemo(
    () =>
      (data ?? []).filter((user) =>
        user.name.toLowerCase().includes(search.toLowerCase()) ||
        user.user_id.toLowerCase().includes(search.toLowerCase())
      ),
    [data, search]
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Gestão de Usuários</h1>
            <p className="text-sm text-muted-foreground mt-1">
              {isLoading ? 'Carregando usuários...' : `${data?.length ?? 0} usuários do tenant`}
            </p>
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
                  <Input placeholder="Nome do usuário" disabled />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">E-mail</Label>
                  <Input type="email" placeholder="email@empresa.com" disabled />
                </div>
                <p className="text-sm text-muted-foreground">
                  O fluxo de convite ainda não está automatizado no backend desta branch. A listagem de usuários já está integrada a dados reais.
                </p>
                <Button
                  className="w-full gap-2"
                  variant="outline"
                  onClick={() => {
                    toast.info('Fluxo de convite ainda não implementado');
                    setInviteOpen(false);
                  }}
                >
                  Fechar
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Buscar por nome ou ID do usuário..." value={search} onChange={e => setSearch(e.target.value)} className="pl-9" />
        </div>

        {isLoading ? (
          <Card>
            <CardContent className="py-10 text-center text-muted-foreground">Carregando usuários...</CardContent>
          </Card>
        ) : isError ? (
          <Card>
            <CardContent className="py-10 flex flex-col items-center gap-3 text-center text-destructive">
              <AlertTriangle className="h-6 w-6" />
              <p className="font-medium">Erro ao carregar usuários</p>
              <p className="text-sm text-muted-foreground">{error instanceof Error ? error.message : 'Falha inesperada'}</p>
              <Button variant="outline" onClick={() => void refetch()}>Tentar novamente</Button>
            </CardContent>
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-muted-foreground">
              Nenhum usuário encontrado para os filtros informados.
            </CardContent>
          </Card>
        ) : (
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
                      <th>Carga Atual</th>
                      <th className="w-12"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((user) => {
                      const sc = statusConfig[user.status];
                      const roleClass = user.role ? ROLE_COLORS[user.role] : 'status-neutral';

                      return (
                        <tr key={user.id}>
                          <td>
                            <div>
                              <p className="font-medium text-sm">{user.name}</p>
                              <p className="text-xs text-muted-foreground font-mono">{user.user_id}</p>
                            </div>
                          </td>
                          <td>
                            <span className={`status-badge ${roleClass}`}>
                              <Shield className="h-3 w-3" />
                              {user.role ? ROLE_LABELS[user.role] : 'Sem perfil'}
                            </span>
                          </td>
                          <td><span className={`status-badge ${sc.cls}`}>{sc.label}</span></td>
                          <td className="text-sm text-muted-foreground">
                            {user.lastAccess ? new Date(user.lastAccess).toLocaleString('pt-BR') : '—'}
                          </td>
                          <td>
                            <Badge variant="secondary" className="text-[10px]">
                              {user.activeCases} caso(s)
                            </Badge>
                          </td>
                          <td>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() => toast.info('Edição de usuários ainda depende de fluxo administrativo dedicado')}
                                >
                                  Editar
                                </DropdownMenuItem>
                                {user.status === 'active' && (
                                  <DropdownMenuItem
                                    className="text-destructive"
                                    onClick={() => toast.info('Suspensão automática ainda não implementada nesta branch')}
                                  >
                                    <Ban className="h-3.5 w-3.5 mr-2" />Suspender
                                  </DropdownMenuItem>
                                )}
                                {user.status === 'suspended' && (
                                  <DropdownMenuItem
                                    onClick={() => toast.info('Reativação automática ainda não implementada nesta branch')}
                                  >
                                    <RefreshCw className="h-3.5 w-3.5 mr-2" />Reativar
                                  </DropdownMenuItem>
                                )}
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
        )}
      </div>
    </AppLayout>
  );
}
