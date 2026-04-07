import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { guardedHandler, adminClient, okResponse, errorResponse, isAuthorizedInternal } from "../_shared/guardrails.ts";

function zapiBaseUrl(): string {
  const instanceId = Deno.env.get("ZAPI_INSTANCE_ID");
  const token = Deno.env.get("ZAPI_TOKEN");
  if (!instanceId || !token) throw new Error("ZAPI credentials not configured");
  return `https://api.z-api.io/instances/${instanceId}/token/${token}`;
}

function zapiHeaders(): Record<string, string> {
  const clientToken = Deno.env.get("ZAPI_CLIENT_TOKEN");
  if (!clientToken) throw new Error("ZAPI_CLIENT_TOKEN not configured");
  return { "Client-Token": clientToken, "Content-Type": "application/json" };
}

function formatPhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (!digits.startsWith("55")) digits = "55" + digits;
  return digits;
}

async function sendText(phone: string, message: string) {
  const res = await fetch(`${zapiBaseUrl()}/send-text`, {
    method: "POST", headers: zapiHeaders(),
    body: JSON.stringify({ phone, message }),
  });
  if (!res.ok) throw new Error(`Z-API send-text failed: ${await res.text()}`);
  return res.json();
}

async function sendImage(phone: string, imageUrl: string, caption: string) {
  const res = await fetch(`${zapiBaseUrl()}/send-image`, {
    method: "POST", headers: zapiHeaders(),
    body: JSON.stringify({ phone, image: imageUrl, caption }),
  });
  if (!res.ok) throw new Error(`Z-API send-image failed: ${await res.text()}`);
  return res.json();
}

function delay(ms: number) { return new Promise(r => setTimeout(r, ms)); }

function formatDateBR(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

serve(guardedHandler("send-payment-link", async (req) => {
  // ── AUTH ──
  if (!isAuthorizedInternal(req)) {
    return errorResponse("Unauthorized", 401);
  }

  const { payment_id, tenant_id } = await req.json();
  if (!payment_id || !tenant_id) return errorResponse("payment_id e tenant_id obrigatórios");

  const sb = adminClient();
  const { data: payment } = await sb.from("asaas_payments")
    .select("*, debtors:devedor_id(id, name, phone_primary)")
    .eq("id", payment_id)
    .eq("tenant_id", tenant_id)
    .single();
  if (!payment) return errorResponse("Pagamento não encontrado ou acesso negado", 404);

  const debtor = payment.debtors as any;
  const nome = debtor?.name || "Senhor(a)";
  const rawPhone = debtor?.phone_primary || "";

  if (!rawPhone) {
    console.error(`send-payment-link: debtor ${debtor?.id} has no phone_primary`);
    return errorResponse("Devedor sem telefone cadastrado", 400);
  }

  const phone = formatPhone(rawPhone);
  const valor = Number(payment.valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const vencimento = formatDateBR(payment.vencimento);

  try {
    if (payment.tipo === "avista") {
      await sendText(phone, `Sr./Sra. ${nome}, o contrato está assinado! ✅ Segue o PIX para pagamento à vista de ${valor}:`);
      await delay(1000);
      if (payment.pix_qr_code_url) {
        await sendImage(phone, payment.pix_qr_code_url, "QR Code PIX");
        await delay(1000);
      }
      if (payment.pix_copia_cola) {
        await sendText(phone, `Copie o código PIX:\n${payment.pix_copia_cola}`);
        await delay(1000);
      }
      await sendText(phone, `⏰ Válido até ${vencimento}. Após o pagamento, envio a confirmação automaticamente.`);
    } else if (payment.tipo === "parcela_entrada") {
      const { count } = await sb.from("asaas_payments")
        .select("id", { count: "exact", head: true })
        .eq("acordo_id", payment.acordo_id)
        .neq("id", payment_id);
      const restantes = count || 0;

      await sendText(phone, `Sr./Sra. ${nome}, contrato assinado! ✅ Segue o PIX da entrada de ${valor}:`);
      await delay(1000);
      if (payment.pix_qr_code_url) {
        await sendImage(phone, payment.pix_qr_code_url, "QR Code PIX");
        await delay(1000);
      }
      if (payment.pix_copia_cola) {
        await sendText(phone, `Código PIX: ${payment.pix_copia_cola}`);
        await delay(1000);
      }
      await sendText(phone, `⏰ Válido até ${vencimento}. As demais ${restantes} parcelas serão enviadas conforme os vencimentos.`);
    } else {
      // Regular installment
      await sendText(phone, `Sr./Sra. ${nome}, segue o PIX da parcela ${payment.numero_parcela}/${payment.total_parcelas} no valor de ${valor}:`);
      await delay(1000);
      if (payment.pix_qr_code_url) {
        await sendImage(phone, payment.pix_qr_code_url, "QR Code PIX");
        await delay(1000);
      }
      if (payment.pix_copia_cola) {
        await sendText(phone, `Código PIX: ${payment.pix_copia_cola}`);
        await delay(1000);
      }
      await sendText(phone, `⏰ Vencimento: ${vencimento}. Após o pagamento, envio a confirmação automaticamente.`);
    }
  } catch (err) {
    console.error("[send-payment-link] Failed to send payment messages:", err);
    return okResponse({ success: false, error: err instanceof Error ? err.message : "whatsapp_send_failed" });
  }

  return okResponse({ success: true });
}));
