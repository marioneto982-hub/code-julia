import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

type AgreementPreview = {
  id: string;
  status: string;
  dados_preenchidos: {
    devedor_nome?: string;
    contrato_texto?: string;
    valor_total?: number | string;
    num_parcelas?: number | string;
  } | null;
  debtors?: { name: string | null } | null;
};

interface ContractPreviewModalProps {
  agreement: AgreementPreview | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onApprove: (agreementId: string) => void;
  onReject: (agreementId: string, reason: string) => void;
  isApproving?: boolean;
  isRejecting?: boolean;
}

export function ContractPreviewModal({
  agreement,
  open,
  onOpenChange,
  onApprove,
  onReject,
  isApproving = false,
  isRejecting = false,
}: ContractPreviewModalProps) {
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const isPending = isApproving || isRejecting;
  const contratoTexto = agreement?.dados_preenchidos?.contrato_texto ?? "";
  const devedorNome = agreement?.debtors?.name ?? agreement?.dados_preenchidos?.devedor_nome ?? "Devedor";

  function handleOpenChange(value: boolean) {
    if (!isPending) {
      setRejectMode(false);
      setRejectReason("");
      onOpenChange(value);
    }
  }

  function handleApprove() {
    if (agreement) onApprove(agreement.id);
  }

  function handleRejectConfirm() {
    if (agreement && rejectReason.trim()) {
      onReject(agreement.id, rejectReason.trim());
      setRejectMode(false);
      setRejectReason("");
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Revisão do contrato — {devedorNome}</DialogTitle>
        </DialogHeader>

        <div className="max-h-[50vh] overflow-y-auto rounded-lg border bg-muted/30 p-4">
          {contratoTexto ? (
            <pre className="whitespace-pre-wrap text-sm font-mono leading-relaxed">{contratoTexto}</pre>
          ) : (
            <p className="text-sm text-muted-foreground">Sem conteúdo de contrato disponível.</p>
          )}
        </div>

        {rejectMode ? (
          <div className="space-y-3">
            <p className="text-sm font-medium">Motivo da recusa</p>
            <Textarea
              placeholder="Descreva o motivo da recusa..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              disabled={isPending}
            />
            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                variant="outline"
                onClick={() => { setRejectMode(false); setRejectReason(""); }}
                disabled={isPending}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                onClick={handleRejectConfirm}
                disabled={isPending || !rejectReason.trim()}
              >
                {isRejecting ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Recusando...</> : "Confirmar recusa"}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setRejectMode(true)}
              disabled={isPending}
            >
              Recusar
            </Button>
            <Button onClick={handleApprove} disabled={isPending}>
              {isApproving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Aprovando...</> : "Aprovar e enviar"}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default ContractPreviewModal;
