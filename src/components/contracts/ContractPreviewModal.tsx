'use client';

import { useState } from 'react';
import { format } from 'date-fns';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Loader2, FileText, DollarSign, Package } from 'lucide-react';
import { cn } from '@/lib/utils';

interface Agreement {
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
  const [showRejectionReason, setShowRejectionReason] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');

  const handleReject = () => {
    if (!showRejectionReason) {
      setShowRejectionReason(true);
      return;
    }
    onReject(agreement.id, rejectionReason);
    handleClose();
  };

  const handleClose = () => {
    setShowRejectionReason(false);
    setRejectionReason('');
    onOpenChange(false);
  };

  const handleApprove = () => {
    onApprove(agreement.id);
    handleClose();
  };

  const formattedDate = format(new Date(agreement.createdAt), 'dd/MM/yyyy HH:mm');

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <DialogTitle className="text-lg font-semibold">
                Prévia do Contrato
              </DialogTitle>
              <p className="text-sm text-muted-foreground mt-2">
                Devedor: <span className="font-medium text-foreground">{agreement.debtorName}</span>
              </p>
            </div>
            <Badge variant="outline" className="ml-2 whitespace-nowrap">
              {formattedDate}
            </Badge>
          </div>
        </DialogHeader>

        <Separator />

        {/* Summary Cards */}
        <div className="grid grid-cols-3 gap-3">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <DollarSign className="h-4 w-4 text-muted-foreground" />
                <p className="text-xs text-muted-foreground font-medium">Valor Total</p>
              </div>
              <p className="text-lg font-semibold">
                {agreement.totalValue.toLocaleString('pt-BR', {
                  style: 'currency',
                  currency: 'BRL',
                })}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <Package className="h-4 w-4 text-muted-foreground" />
                <p className="text-xs text-muted-foreground font-medium">Parcelas</p>
              </div>
              <p className="text-lg font-semibold">{agreement.installments}x</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4">
              <div className="flex items-center gap-2 mb-2">
                <FileText className="h-4 w-4 text-muted-foreground" />
                <p className="text-xs text-muted-foreground font-medium">Status</p>
              </div>
              <Badge variant="secondary" className="text-xs">
                Pendente
              </Badge>
            </CardContent>
          </Card>
        </div>

        <Separator />

        {/* Contract Text */}
        <div className="space-y-2">
          <p className="text-sm font-medium">Texto do Contrato</p>
          <div className="border rounded-md bg-muted/30 p-4 max-h-96 overflow-y-auto">
            <pre className="font-mono text-sm whitespace-pre-wrap text-foreground break-words">
              {agreement.contractText}
            </pre>
          </div>
        </div>

        {/* Rejection Reason Textarea */}
        {showRejectionReason && (
          <div className="space-y-2 bg-destructive/5 border border-destructive/20 rounded-md p-4">
            <label className="text-sm font-medium text-destructive">
              Motivo da Rejeição
            </label>
            <Textarea
              placeholder="Descreva o motivo da rejeição..."
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              className="min-h-20 resize-none"
            />
          </div>
        )}

        <Separator />

        {/* Footer Actions */}
        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="destructive"
            onClick={handleReject}
            disabled={isRejecting || isApproving}
          >
            {isRejecting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {showRejectionReason ? 'Confirmar Rejeição' : 'Rejeitar'}
          </Button>

          <Button
            onClick={handleApprove}
            disabled={isApproving || isRejecting}
            className={cn(
              'bg-green-600 hover:bg-green-700 text-white',
              (isApproving || isRejecting) && 'opacity-60'
            )}
          >
            {isApproving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Aprovar e Enviar ZapSign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
