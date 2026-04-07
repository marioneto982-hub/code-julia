import { useAuth } from '@/contexts/AuthContext';
import { canAccessPage, canPerformAction, getMaskingLevel, type AppRole, type MaskingLevel } from '@/lib/permissions';

export function usePermission(action?: string, resource?: string): boolean {
  const { role } = useAuth();
  if (!action || !resource) return true;
  return canPerformAction(role, resource, action as any);
}

export function usePageAccess(path: string): boolean {
  const { role } = useAuth();
  return canAccessPage(role, path);
}

export function useDataMasking(field: 'cpf' | 'phone' | 'address'): MaskingLevel {
  const { role } = useAuth();
  return getMaskingLevel(role, field);
}

export function useRole(): AppRole | null {
  const { role } = useAuth();
  return role;
}
