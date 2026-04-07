'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';

export interface Agreement {
  id: string;
  debtorName: string;
  totalValue: number;
  installments: number;
  contractText: string;
  createdAt: string;
}

interface ContractPreviewModalProps {
  agreement: Agreement;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApprove: (id: string) => void;
  onReject: (id: string, reason: string) => void;
  isApproving: boolean;
  isRejecting: boolean;
}

export function ContractPreviewModal({
  agreement,
  open,
  onOpenChange,
  onApprove,
  onReject,
  isApproving,
  isRejecting,
}: ContractPreviewModalProps) {
  const [isRejecting_, setIsRejecting] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  const handleRejectionStart = () => {
    setIsRejecting(true);
    setRejectionReason('');
  };

  const handleRejectionCancel = () => {
    setIsRejecting(false);
    setRejectionReason('');
  };

  const handleRejectionSubmit = async () => {
    if (!rejectionReason.trim()) return;
    await onReject(agreement.id, rejectionReason.trim());
    setIsRejecting(false);
    setRejectionReason('');
  };

  const formattedDate = format(new Date(agreement.createdAt), "d 'de' MMMM 'de' yyyy 'às' HH:mm", {
    locale: ptBR,
  });

  const formattedValue = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(agreement.totalValue);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <DialogHeader>
          <div className="flex flex-col space-y-1">
            <DialogTitle className="text-xl">{agreement.debtorName}</DialogTitle>
            <p className="text-sm text-muted-foreground">{formattedDate}</p>
          </div>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Summary Cards */}
          <div className="grid grid-cols-3 gap-3">
            {/* Total Value Card */}
            <Card>
              <CardContent className="p-4 flex flex-col items-center text-center">
                <p className="text-xs text-muted-foreground mb-2">Valor Total</p>
                <p className="text-lg font-semibold">{formattedValue}</p>
              </CardContent>
            </Card>

            {/* Installments Card */}
            <Card>
              <CardContent className="p-4 flex flex-col items-center text-center">
                <p className="text-xs text-muted-foreground mb-2">Parcelas</p>
                <p className="text-lg font-semibold">{agreement.installments}</p>
              </CardContent>
            </Card>

            {/* Status Card */}
            <Card>
              <CardContent className="p-4 flex flex-col items-center text-center">
                <p className="text-xs text-muted-foreground mb-2">Status</p>
                <Badge variant="secondary" className="text-xs">
                  Aguardando revisão
                </Badge>
              </CardContent>
            </Card>
          </div>

          <Separator />

          {/* Contract Text */}
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Contrato</h3>
            <div className="max-h-96 overflow-y-auto border rounded-md bg-background">
              <pre className="p-4 font-mono text-sm whitespace-pre-wrap break-words text-foreground">
                {agreement.contractText}
              </pre>
            </div>
          </div>

          <Separator />

          {/* Rejection Form (conditional) */}
          {isRejecting_ && (
            <div className="space-y-3 bg-destructive/5 p-4 rounded-md border border-destructive/20">
              <h3 className="text-sm font-semibold text-destructive">Motivo da Rejeição</h3>
              <Textarea
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Descreva o motivo da rejeição..."
                className="resize-none"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="flex-row justify-between pt-4">
          <Button
            variant="destructive"
            disabled={isApproving || isRejecting}
            onClick={isRejecting_ ? handleRejectionCancel : handleRejectionStart}
          >
            {isRejecting_ ? 'Cancelar' : 'Rejeitar'}
          </Button>

          {isRejecting_ ? (
            <Button
              onClick={handleRejectionSubmit}
              disabled={!rejectionReason.trim() || isRejecting}
              variant="destructive"
            >
              {isRejecting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar Rejeição
            </Button>
          ) : (
            <Button
              onClick={() => onApprove(agreement.id)}
              disabled={isApproving || isRejecting}
              className="bg-green-600 hover:bg-green-700"
            >
              {isApproving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Aprovar e Enviar ZapSign
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
