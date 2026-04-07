import { useState } from "react";
import { MessageSquare, Send, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useWhatsApp } from "@/hooks/useWhatsApp";
import { useAuth } from "@/contexts/AuthContext";
import { formatPhoneDisplay } from "@/services/whatsappService";

export function WhatsAppTestButton() {
  const { role } = useAuth();
  const { sendMessage, isSending, checkStatus } = useWhatsApp();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("Olá! Este é um teste de envio via Z-API pelo RecuperaCRM. 🚀");
  const [statusInfo, setStatusInfo] = useState<string | null>(null);

  // Only show for admin roles
  if (!role || !["super_admin", "tenant_admin", "admin"].includes(role)) {
    return null;
  }

  const handleCheckStatus = async () => {
    setStatusInfo("Verificando...");
    const result = await checkStatus();
    if (result.connected) {
      const s = result.status;
      setStatusInfo(`✅ Conectado — ${s?.connected ? "Online" : JSON.stringify(s)}`);
    } else {
      setStatusInfo("❌ Desconectado ou indisponível");
    }
  };

  const handleSend = async () => {
    const result = await sendMessage(phone, message);
    if (result.success) {
      setOpen(false);
      setPhone("");
    }
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="gap-1.5 text-xs border-green-600/30 text-green-700 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-950/30"
      >
        <MessageSquare className="h-3.5 w-3.5" />
        Testar WhatsApp Z-API
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5 text-green-600" />
              Teste de envio — Z-API WhatsApp
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-muted-foreground">Telefone (com DDD)</label>
              <Input
                placeholder="Ex: 83998850328"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1"
              />
              {phone && (
                <p className="text-xs text-muted-foreground mt-1">
                  Será enviado para: {formatPhoneDisplay(phone.replace(/\D/g, "").startsWith("55") ? phone : "55" + phone.replace(/\D/g, ""))}
                </p>
              )}
            </div>

            <div>
              <label className="text-sm font-medium text-muted-foreground">Mensagem</label>
              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={4}
                className="mt-1"
              />
            </div>

            {statusInfo && (
              <div className="text-sm p-2 rounded bg-secondary">
                {statusInfo}
              </div>
            )}
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button variant="outline" size="sm" onClick={handleCheckStatus}>
              Verificar Status
            </Button>
            <Button
              onClick={handleSend}
              disabled={isSending || !phone || !message}
              className="gap-1.5 bg-green-600 hover:bg-green-700 text-white"
            >
              {isSending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Enviar teste
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
