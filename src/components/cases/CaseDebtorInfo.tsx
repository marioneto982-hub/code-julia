import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SensitiveData } from '@/components/auth/SensitiveData';
import { User } from 'lucide-react';

interface Props {
  debtor: any;
}

export function CaseDebtorInfo({ debtor }: Props) {
  if (!debtor) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          <User className="h-4 w-4" /> Dados do Devedor
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div>
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5">Nome</p>
            <p className="font-medium">{debtor.name}</p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5">CPF/CNPJ</p>
            <p className="font-medium">
              <SensitiveData value={debtor.document_number} type="cpf" />
            </p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5">Tipo</p>
            <p className="font-medium uppercase">{debtor.document_type}</p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5">Telefone principal</p>
            <p className="font-medium">
              <SensitiveData value={debtor.phone_primary || '—'} type="phone" />
            </p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5">Telefone secundário</p>
            <p className="font-medium">
              <SensitiveData value={debtor.phone_secondary || '—'} type="phone" />
            </p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5">E-mail</p>
            <p className="font-medium">{debtor.email || '—'}</p>
          </div>
          <div className="md:col-span-2">
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5">Endereço</p>
            <p className="font-medium">
              {[debtor.address_street, debtor.address_city, debtor.address_state, debtor.address_zip].filter(Boolean).join(', ') || '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-muted-foreground uppercase tracking-wider mb-0.5">Score de contato</p>
            <p className="font-medium">{debtor.contact_score ?? '—'}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
