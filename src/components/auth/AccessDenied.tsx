import { ShieldX, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useNavigate } from 'react-router-dom';
import { ROLE_LABELS, type AppRole } from '@/lib/permissions';
import { AppLayout } from '@/components/layout/AppLayout';

interface AccessDeniedProps {
  role: AppRole;
  path: string;
}

export function AccessDenied({ role, path }: AccessDeniedProps) {
  const navigate = useNavigate();

  return (
    <AppLayout>
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card className="max-w-md w-full">
          <CardContent className="p-8 text-center space-y-4">
            <div className="h-14 w-14 rounded-full bg-destructive/10 flex items-center justify-center mx-auto">
              <ShieldX className="h-7 w-7 text-destructive" />
            </div>
            <h2 className="text-lg font-bold">Acesso Negado</h2>
            <p className="text-sm text-muted-foreground">
              Você não tem permissão para acessar esta página.
              Seu perfil atual é <strong>{ROLE_LABELS[role]}</strong>.
            </p>
            <p className="text-xs text-muted-foreground">
              Entre em contato com o administrador se precisar de acesso.
            </p>
            <Button onClick={() => navigate('/')} variant="outline" className="gap-2">
              <ArrowLeft className="h-4 w-4" /> Voltar ao Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
