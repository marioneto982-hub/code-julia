import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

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

async function sendWhatsAppMessage(phone: string, message: string) {
  const url = `${zapiBaseUrl()}/send-text`;
  const resp = await fetch(url, {
    method: "POST",
    headers: zapiHeaders(),
    body: JSON.stringify({ phone, message }),
  });
  const data = await resp.json();
  console.log("Reminder sent:", resp.status);
  return data;
}

Deno.serve(guardedHandler("scheduled-reminder", async () => {
  const sb = adminClient();
  const today = new Date().toISOString().split("T")[0];

  const { data: promises, error } = await sb
    .from("case_promises")
    .select("id, promised_value, promised_date, case_id, tenant_id, collection_cases(debtor_id, debtors(name, phone_primary))")
    .eq("status", "active")
    .eq("promised_date", today)
    .eq("reminder_sent", false)
    .limit(50) as any;

  if (error) return okResponse({ ok: true, note: "internal_error_handled", error: error.message });

  let sentCount = 0;

  for (const promise of (promises || [])) {
    const debtor = promise.collection_cases?.debtors;
    if (!debtor?.phone_primary) continue;

    const firstName = (debtor.name || "").split(" ")[0] || "Cliente";
    const value = Number(promise.promised_value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const message = `Olá ${firstName}, tudo bem? 😊\n\nPassando para lembrar que hoje é o dia que você confirmou para regularizar sua pendência de ${value}.\n\nPosso te enviar o link de pagamento agora? É só me responder aqui.`;

    let phone = debtor.phone_primary.replace(/\D/g, "");
    if (!phone.startsWith("55")) phone = "55" + phone;

    try {
      await sendWhatsAppMessage(phone, message);
      await sb.from("case_promises").update({ reminder_sent: true, reminder_sent_at: new Date().toISOString() }).eq("id", promise.id);
      await sb.from("case_interactions").insert({
        tenant_id: promise.tenant_id, case_id: promise.case_id,
        channel: "whatsapp", emitter_type: "ai", emitter_name: "Julia",
        content: message, content_type: "text", delivery_status: "sent",
        interaction_classification: "reminder",
      });
      sentCount++;
    } catch (e) {
      console.error(`Failed to send reminder for promise ${promise.id}:`, e);
    }
  }

  return okResponse({ success: true, reminders_sent: sentCount, total_due: (promises || []).length });
}));
