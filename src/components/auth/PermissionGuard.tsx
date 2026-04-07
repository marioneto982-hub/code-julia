import { usePermission } from '@/hooks/usePermission';
import type { ReactNode } from 'react';

interface PermissionGuardProps {
  action: string;
  resource: string;
  children: ReactNode;
  fallback?: ReactNode;
}

export function PermissionGuard({ action, resource, children, fallback = null }: PermissionGuardProps) {
  const hasPermission = usePermission(action, resource);
  return hasPermission ? <>{children}</> : <>{fallback}</>;
}
