export type AppRole = 'super_admin' | 'tenant_admin' | 'supervisor' | 'operator' | 'auditor' | 'readonly';

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: 'Administrador',
  tenant_admin: 'Gestor de Cobrança',
  supervisor: 'Supervisor',
  operator: 'Operador',
  auditor: 'Compliance / Jurídico',
  readonly: 'Leitura',
};

export const ROLE_COLORS: Record<AppRole, string> = {
  super_admin: 'status-danger',
  tenant_admin: 'status-warning',
  supervisor: 'status-info',
  operator: 'status-success',
  auditor: 'status-pending',
  readonly: 'status-neutral',
};

// Page access matrix
const PAGE_ACCESS: Record<string, AppRole[]> = {
  '/': ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly'],
  '/operational': ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
  '/inbox': ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
  '/cases': ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly'],
  '/debtors': ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly'],
  '/debts': ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly'],
  '/contacts': ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor'],
  '/negotiations': ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor'],
  '/agreements': ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly'],
  '/promises': ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
  '/documents': ['super_admin', 'tenant_admin', 'supervisor', 'auditor'],
  '/documents/templates': ['super_admin', 'tenant_admin', 'auditor'],
  '/documents/history': ['super_admin', 'tenant_admin', 'supervisor', 'auditor'],
  '/documents/generate': ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
  '/approvals': ['super_admin', 'tenant_admin', 'supervisor', 'auditor'],
  '/approvals/settings': ['super_admin'],
  '/audit': ['super_admin', 'tenant_admin', 'auditor'],
  '/audit/dashboard': ['super_admin', 'tenant_admin', 'auditor'],
  '/audit/user': ['super_admin', 'auditor'],
  '/boletos': ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly'],
  '/reports': ['super_admin', 'tenant_admin', 'supervisor', 'auditor', 'readonly'],
  '/import': ['super_admin', 'tenant_admin'],
  '/collection-rules': ['super_admin', 'tenant_admin'],
  '/settings': ['super_admin'],
  '/users': ['super_admin', 'tenant_admin'],
  '/permissions': ['super_admin'],
  '/portfolio-assignments': ['super_admin', 'tenant_admin', 'supervisor'],
  '/case-assignment': ['super_admin', 'tenant_admin', 'supervisor'],
  '/ai-config': ['super_admin', 'tenant_admin'],
  '/escalated-cases': ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
  '/operator-inbox': ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
  '/ai-audit': ['super_admin', 'tenant_admin', 'supervisor', 'auditor'],
  '/integrations': ['super_admin'],
  '/integrations/logs': ['super_admin', 'auditor'],
  '/admin/api-keys': ['super_admin', 'tenant_admin'],
  '/admin/webhooks': ['super_admin', 'tenant_admin'],
  '/admin/subscription': ['super_admin', 'tenant_admin'],
  '/admin/health': ['super_admin', 'tenant_admin'],
  '/admin/goals': ['super_admin', 'tenant_admin', 'supervisor'],
  '/admin/financial-config': ['super_admin', 'tenant_admin'],
  '/compliance/lgpd': ['super_admin', 'tenant_admin', 'auditor'],
  '/compliance/restrictions': ['super_admin', 'tenant_admin', 'auditor'],
  '/help': ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor', 'readonly'],
  '/negativation': ['super_admin', 'tenant_admin', 'supervisor', 'auditor'],
  '/negativation/config': ['super_admin', 'tenant_admin'],
  '/voip': ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
  '/voip/config': ['super_admin', 'tenant_admin'],
  '/errors': ['super_admin', 'tenant_admin', 'supervisor'],
  '/settings/payments': ['super_admin', 'tenant_admin'],
  '/settings/zapsign': ['super_admin', 'tenant_admin'],
  '/signed-agreements': ['super_admin', 'tenant_admin', 'supervisor', 'operator', 'auditor'],
};

// Action permissions
type Action = 'create' | 'edit' | 'delete' | 'export' | 'assign' | 'approve' | 'dispatch';
const ACTION_ACCESS: Record<string, Record<string, AppRole[]>> = {
  cases: {
    create: ['super_admin', 'tenant_admin', 'supervisor'],
    edit: ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
    delete: ['super_admin'],
    export: ['super_admin', 'tenant_admin', 'supervisor', 'auditor'],
    assign: ['super_admin', 'tenant_admin', 'supervisor'],
    approve: ['super_admin', 'tenant_admin', 'supervisor'],
  },
  negotiations: {
    create: ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
    edit: ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
    delete: ['super_admin'],
    export: ['super_admin', 'tenant_admin', 'auditor'],
    assign: ['super_admin', 'tenant_admin', 'supervisor'],
    approve: ['super_admin', 'tenant_admin', 'supervisor'],
  },
  users: {
    create: ['super_admin', 'tenant_admin'],
    edit: ['super_admin', 'tenant_admin'],
    delete: ['super_admin'],
    export: ['super_admin'],
    assign: ['super_admin', 'tenant_admin'],
    approve: ['super_admin'],
  },
  ai_agent: {
    dispatch: ['super_admin', 'tenant_admin', 'supervisor', 'operator'],
  },
};

// Data masking levels
export type MaskingLevel = 'full' | 'partial' | 'hidden';
const DATA_MASKING: Record<AppRole, { cpf: MaskingLevel; phone: MaskingLevel; address: MaskingLevel }> = {
  super_admin: { cpf: 'full', phone: 'full', address: 'full' },
  tenant_admin: { cpf: 'full', phone: 'full', address: 'full' },
  supervisor: { cpf: 'partial', phone: 'full', address: 'full' },
  operator: { cpf: 'partial', phone: 'partial', address: 'partial' },
  auditor: { cpf: 'full', phone: 'full', address: 'full' },
  readonly: { cpf: 'partial', phone: 'partial', address: 'hidden' },
};

export function canAccessPage(role: AppRole | null, path: string): boolean {
  if (!role) return false;
  const allowed = PAGE_ACCESS[path];
  if (!allowed) return true; // Unknown pages default to allowed
  return allowed.includes(role);
}

export function canPerformAction(role: AppRole | null, resource: string, action: Action): boolean {
  if (!role) return false;
  const resourceActions = ACTION_ACCESS[resource];
  if (!resourceActions) return false;
  const allowed = resourceActions[action];
  if (!allowed) return false;
  return allowed.includes(role);
}

export function getMaskingLevel(role: AppRole | null, field: 'cpf' | 'phone' | 'address'): MaskingLevel {
  if (!role) return 'hidden';
  return DATA_MASKING[role][field];
}

export function maskCPF(value: string, level: MaskingLevel): string {
  if (level === 'full') return value;
  if (level === 'hidden') return '***.***.***-**';
  // partial: show middle digits
  const digits = value.replace(/\D/g, '');
  if (digits.length < 11) return value;
  return `***.${digits.slice(3, 6)}.${digits.slice(6, 9)}-**`;
}

export function maskPhone(value: string, level: MaskingLevel): string {
  if (level === 'full') return value;
  if (level === 'hidden') return '(**) *****-****';
  // partial: show last 4
  const match = value.match(/\((\d{2})\)\s*(\d{4,5})-?(\d{4})/);
  if (!match) return value;
  return `(${match[1]}) ****-${match[3]}`;
}

export function maskCNPJ(value: string, level: MaskingLevel): string {
  if (level === 'full') return value;
  if (level === 'hidden') return '**.***.****/****-**';
  const digits = value.replace(/\D/g, '');
  if (digits.length < 14) return value;
  return `**.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-**`;
}

export function getAccessiblePages(role: AppRole | null): string[] {
  if (!role) return [];
  return Object.entries(PAGE_ACCESS)
    .filter(([, roles]) => roles.includes(role))
    .map(([path]) => path);
}
