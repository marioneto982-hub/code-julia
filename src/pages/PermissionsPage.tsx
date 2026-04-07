import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Shield, Check, X, Minus, AlertTriangle, Eye } from 'lucide-react';
import { ROLE_LABELS, type AppRole } from '@/lib/permissions';

const roles: AppRole[] = ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly'];

const roleBadgeCls: Record<AppRole, string> = {
  super_admin: 'status-danger',
  tenant_admin: 'status-warning',
  supervisor: 'status-info',
  operator: 'status-success',
  auditor: 'status-pending',
  readonly: 'status-neutral',
};

const modules = [
  'Dashboard', 'Inbox', 'Casos', 'Devedores', 'Dívidas', 'Interações',
  'Negociações', 'Acordos', 'Aprovações', 'Auditoria', 'Relatórios',
  'Importação', 'Régua', 'Configurações', 'Usuários', 'Permissões',
];

// Simplified access matrix: true = full, 'r' = read-only, false = no access
const accessMatrix: Record<string, Record<AppRole, boolean | 'r'>> = {
  Dashboard:      { super_admin: true, tenant_admin: true, supervisor: true, operator: true, auditor: 'r', readonly: 'r' },
  Inbox:          { super_admin: true, tenant_admin: true, supervisor: true, operator: true, auditor: false, readonly: false },
  Casos:          { super_admin: true, tenant_admin: true, supervisor: true, operator: true, auditor: 'r', readonly: 'r' },
  Devedores:      { super_admin: true, tenant_admin: true, supervisor: true, operator: true, auditor: 'r', readonly: 'r' },
  Dívidas:        { super_admin: true, tenant_admin: true, supervisor: true, operator: true, auditor: 'r', readonly: 'r' },
  Interações:     { super_admin: true, tenant_admin: true, supervisor: true, operator: true, auditor: 'r', readonly: false },
  Negociações:    { super_admin: true, tenant_admin: true, supervisor: true, operator: true, auditor: 'r', readonly: false },
  Acordos:        { super_admin: true, tenant_admin: true, supervisor: true, operator: true, auditor: 'r', readonly: 'r' },
  Aprovações:     { super_admin: true, tenant_admin: true, supervisor: true, operator: false, auditor: false, readonly: false },
  Auditoria:      { super_admin: true, tenant_admin: false, supervisor: false, operator: false, auditor: true, readonly: false },
  Relatórios:     { super_admin: true, tenant_admin: true, supervisor: true, operator: false, auditor: 'r', readonly: 'r' },
  Importação:     { super_admin: true, tenant_admin: true, supervisor: false, operator: false, auditor: false, readonly: false },
  Régua:          { super_admin: true, tenant_admin: true, supervisor: false, operator: false, auditor: false, readonly: false },
  Configurações:  { super_admin: true, tenant_admin: false, supervisor: false, operator: false, auditor: false, readonly: false },
  Usuários:       { super_admin: true, tenant_admin: true, supervisor: false, operator: false, auditor: false, readonly: false },
  Permissões:     { super_admin: true, tenant_admin: false, supervisor: false, operator: false, auditor: false, readonly: false },
};

const dataMasking: Record<string, Record<AppRole, string>> = {
  CPF:      { super_admin: 'Completo', tenant_admin: 'Completo', supervisor: 'Parcial', operator: 'Parcial', auditor: 'Completo', readonly: 'Parcial' },
  Telefone: { super_admin: 'Completo', tenant_admin: 'Completo', supervisor: 'Completo', operator: 'Parcial', auditor: 'Completo', readonly: 'Parcial' },
  Endereço: { super_admin: 'Completo', tenant_admin: 'Completo', supervisor: 'Completo', operator: 'Parcial', auditor: 'Completo', readonly: 'Oculto' },
};

function AccessIcon({ value }: { value: boolean | 'r' }) {
  if (value === true) return <Check className="h-4 w-4 text-status-success" />;
  if (value === 'r') return <Eye className="h-3.5 w-3.5 text-status-info" />;
  return <X className="h-4 w-4 text-muted-foreground/40" />;
}

export default function PermissionsPage() {
  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Perfis e Permissões</h1>
          <p className="text-sm text-muted-foreground mt-1">Matriz de controle de acesso do sistema</p>
        </div>

        {/* Role badges */}
        <div className="flex flex-wrap gap-3">
          {roles.map(r => (
            <div key={r} className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-card">
              <Shield className="h-4 w-4 text-muted-foreground" />
              <span className={`status-badge ${roleBadgeCls[r]}`}>{ROLE_LABELS[r]}</span>
            </div>
          ))}
        </div>

        {/* Alert */}
        <div className="flex items-start gap-2 p-3 rounded-lg border bg-status-warning/5 border-status-warning/20">
          <AlertTriangle className="h-4 w-4 text-status-warning shrink-0 mt-0.5" />
          <p className="text-xs text-muted-foreground">Alterações de permissão requerem nova sessão do usuário para entrar em vigor.</p>
        </div>

        {/* Access Matrix */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">Acesso por Módulo</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="sticky left-0 bg-muted/50 z-10">Módulo</th>
                    {roles.map(r => <th key={r} className="text-center text-[10px]">{ROLE_LABELS[r]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {modules.map(m => (
                    <tr key={m}>
                      <td className="sticky left-0 bg-card z-10 font-medium text-sm">{m}</td>
                      {roles.map(r => (
                        <td key={r} className="text-center"><AccessIcon value={accessMatrix[m]?.[r] ?? false} /></td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Data Masking */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">Mascaramento de Dados Sensíveis</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="sticky left-0 bg-muted/50 z-10">Campo</th>
                    {roles.map(r => <th key={r} className="text-center text-[10px]">{ROLE_LABELS[r]}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(dataMasking).map(([field, perRole]) => (
                    <tr key={field}>
                      <td className="sticky left-0 bg-card z-10 font-medium text-sm">{field}</td>
                      {roles.map(r => (
                        <td key={r} className="text-center">
                          <span className={`text-xs font-medium ${perRole[r] === 'Completo' ? 'text-status-success' : perRole[r] === 'Parcial' ? 'text-status-warning' : 'text-status-danger'}`}>
                            {perRole[r]}
                          </span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Wallet restriction toggle */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold">Restrição por Carteira</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm">Operador restrito às carteiras atribuídas</Label>
                <p className="text-xs text-muted-foreground mt-0.5">Quando ativo, operadores só veem casos e devedores das carteiras a eles atribuídas.</p>
              </div>
              <Switch defaultChecked />
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
