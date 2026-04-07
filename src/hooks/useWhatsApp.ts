import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { validatePhone, sanitizePhone } from "@/services/whatsappService";

interface SendOptions {
  case_id?: string;
  debtor_id?: string;
}

interface SendResult {
  success: boolean;
  message_id?: string;
  error?: string;
}

export function useWhatsApp() {
  const [isSending, setIsSending] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  const sendMessage = async (
    phone: string,
    message: string,
    options?: SendOptions
  ): Promise<SendResult> => {
    setLastError(null);

    if (!validatePhone(phone)) {
      const err = "Número de telefone inválido. Use formato com DDD.";
      setLastError(err);
      toast.error(err);
      return { success: false, error: err };
    }

    if (!message.trim()) {
      const err = "Mensagem não pode estar vazia.";
      setLastError(err);
      toast.error(err);
      return { success: false, error: err };
    }

    setIsSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-whatsapp", {
        body: {
          phone: sanitizePhone(phone),
          message: message.trim(),
          case_id: options?.case_id,
          debtor_id: options?.debtor_id,
        },
      });

      if (error) {
        const errMsg = (error as any)?.message || "Falha ao enviar mensagem. Tente novamente.";
        setLastError(errMsg);
        toast.error(errMsg);
        return { success: false, error: errMsg };
      }

      if (!data?.success) {
        const errMsg = data?.error || "Falha ao enviar mensagem. Tente novamente.";
        setLastError(errMsg);
        toast.error(errMsg);
        return { success: false, error: errMsg };
      }

      toast.success("✅ Mensagem enviada via WhatsApp");
      return { success: true, message_id: data.message_id };
    } catch (err) {
      const errMsg = "Serviço de WhatsApp temporariamente indisponível.";
      setLastError(errMsg);
      toast.error(errMsg);
      return { success: false, error: errMsg };
    } finally {
      setIsSending(false);
    }
  };

  const checkStatus = async () => {
    try {
      const { data, error } = await supabase.functions.invoke("send-whatsapp", {
        body: { action: "status" },
      });
      if (error || !data?.success) return { connected: false };
      return { connected: true, status: data.status };
    } catch {
      return { connected: false };
    }
  };

  return { sendMessage, isSending, lastError, checkStatus };
}
