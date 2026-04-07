import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const STEPS = ['Upload', 'Mapeamento', 'Validação', 'Duplicidades', 'Estratégia', 'Revisão', 'Processamento', 'Relatório'];

interface ImportStepperProps {
  currentStep: number;
}

export function ImportStepper({ currentStep }: ImportStepperProps) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto pb-2">
      {STEPS.map((label, idx) => (
        <div key={idx} className="flex items-center">
          <div className="flex flex-col items-center gap-1">
            <div className={cn(
              "w-8 h-8 rounded-full flex items-center justify-center text-xs font-medium border-2 transition-colors",
              idx < currentStep && "bg-primary border-primary text-primary-foreground",
              idx === currentStep && "border-primary text-primary bg-primary/10",
              idx > currentStep && "border-muted-foreground/30 text-muted-foreground"
            )}>
              {idx < currentStep ? <Check className="h-4 w-4" /> : idx + 1}
            </div>
            <span className={cn("text-[10px] whitespace-nowrap", idx <= currentStep ? "text-foreground font-medium" : "text-muted-foreground")}>
              {label}
            </span>
          </div>
          {idx < STEPS.length - 1 && (
            <div className={cn("w-6 h-0.5 mx-0.5 mt-[-16px]", idx < currentStep ? "bg-primary" : "bg-muted-foreground/30")} />
          )}
        </div>
      ))}
    </div>
  );
}
