import { useState } from "react";
import { MessageSquare, Send, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useWhatsApp } from "@/hooks/useWhatsApp";
import { formatPhoneDisplay, validatePhone } from "@/services/whatsappService";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  phone: string;
  debtorName: string;
  caseId?: string;
  debtorId?: string;
  debtValue?: number;
}

function buildDefaultMessage(name: string, value?: number): string {
  const val = value
    ? value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    : "pendente";
  return `Olá ${name}! 😊 Aqui é a Julia do RecuperaCRM. Gostaria de conversar sobre uma pendência no seu nome de ${val}. Temos condições especiais para resolver isso hoje. Posso te apresentar as opções?`;
}

export function WhatsAppSendModal({ open, onOpenChange, phone, debtorName, caseId, debtorId, debtValue }: Props) {
  const { sendMessage, isSending } = useWhatsApp();
  const [message, setMessage] = useState(() => buildDefaultMessage(debtorName, debtValue));

  const isPhoneValid = validatePhone(phone);

  const handleSend = async () => {
    const result = await sendMessage(phone, message, { case_id: caseId, debtor_id: debtorId });
    if (result.success) {
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-green-600" />
            Enviar WhatsApp para {debtorName}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="text-sm">
            <span className="text-muted-foreground">Para: </span>
            <span className="font-medium">
              {isPhoneValid ? formatPhoneDisplay(phone) : phone || "Sem telefone"}
            </span>
            {!isPhoneValid && (
              <p className="text-xs text-destructive mt-1">
                Número de telefone inválido. Use formato com DDD.
              </p>
            )}
          </div>

          <div>
            <label className="text-sm font-medium text-muted-foreground">Mensagem</label>
            <Textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={5}
              className="mt-1"
            />
            <p className="text-xs text-muted-foreground mt-1">
              {message.length} caracteres
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            onClick={handleSend}
            disabled={isSending || !isPhoneValid || !message.trim()}
            className="gap-1.5 bg-green-600 hover:bg-green-700 text-white"
          >
            {isSending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Enviar WhatsApp
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
