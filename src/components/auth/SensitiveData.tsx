import { useDataMasking } from '@/hooks/usePermission';
import { maskCPF, maskPhone, maskCNPJ, type MaskingLevel } from '@/lib/permissions';
import { Eye } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

interface SensitiveDataProps {
  value: string;
  type: 'cpf' | 'cnpj' | 'phone' | 'address';
  className?: string;
}

export function SensitiveData({ value, type, className }: SensitiveDataProps) {
  const field = type === 'cnpj' ? 'cpf' : type;
  const level = useDataMasking(field as 'cpf' | 'phone' | 'address');

  let displayed: string;
  if (type === 'cpf') displayed = maskCPF(value, level);
  else if (type === 'cnpj') displayed = maskCNPJ(value, level);
  else if (type === 'phone') displayed = maskPhone(value, level);
  else if (type === 'address') displayed = level === 'full' ? value : level === 'partial' ? value.slice(0, 10) + '...' : '***';
  else displayed = value;

  const isMasked = displayed !== value;

  if (isMasked) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span className={`inline-flex items-center gap-1 ${className || ''}`}>
            {displayed}
            <Eye className="h-3 w-3 text-muted-foreground" />
          </span>
        </TooltipTrigger>
        <TooltipContent>
          <p className="text-xs">Dado protegido — acesso restrito ao seu perfil</p>
        </TooltipContent>
      </Tooltip>
    );
  }

  return <span className={className}>{displayed}</span>;
}
