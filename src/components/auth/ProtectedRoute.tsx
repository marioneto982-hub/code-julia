import { useAuth } from '@/contexts/AuthContext';
import { canAccessPage } from '@/lib/permissions';
import { Navigate, useLocation } from 'react-router-dom';
import { AccessDenied } from './AccessDenied';
import { Loader2 } from 'lucide-react';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredPath?: string;
}

export function ProtectedRoute({ children, requiredPath }: ProtectedRouteProps) {
  const { user, role, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const path = requiredPath || location.pathname;
  if (role && !canAccessPage(role, path)) {
    return <AccessDenied role={role} path={path} />;
  }

  return <>{children}</>;
}
