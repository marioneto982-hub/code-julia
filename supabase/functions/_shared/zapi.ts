/**
 * RECUPERACRM — Z-API helpers compartilhados entre Edge Functions.
 * Envio de mensagens WhatsApp via Z-API.
 */

export function zapiBaseUrl(): string {
  const instanceId = Deno.env.get("ZAPI_INSTANCE_ID");
  const token = Deno.env.get("ZAPI_TOKEN");
  if (!instanceId || !token) throw new Error("ZAPI credentials not configured");
  return `https://api.z-api.io/instances/${instanceId}/token/${token}`;
}

export function zapiHeaders(): Record<string, string> {
  const clientToken = Deno.env.get("ZAPI_CLIENT_TOKEN");
  if (!clientToken) throw new Error("ZAPI_CLIENT_TOKEN not configured");
  return { "Client-Token": clientToken, "Content-Type": "application/json" };
}

export function formatPhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (!digits.startsWith("55")) digits = "55" + digits;
  return digits;
}

export async function sendText(phone: string, message: string): Promise<unknown> {
  const res = await fetch(`${zapiBaseUrl()}/send-text`, {
    method: "POST",
    headers: zapiHeaders(),
    body: JSON.stringify({ phone, message }),
  });
  if (!res.ok) throw new Error(`Z-API send-text failed: ${await res.text()}`);
  return res.json();
}

export async function sendImage(phone: string, imageUrl: string, caption: string): Promise<unknown> {
  const res = await fetch(`${zapiBaseUrl()}/send-image`, {
    method: "POST",
    headers: zapiHeaders(),
    body: JSON.stringify({ phone, image: imageUrl, caption }),
  });
  if (!res.ok) throw new Error(`Z-API send-image failed: ${await res.text()}`);
  return res.json();
}

export function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function formatDateBR(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export function formatCurrencyBR(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Data de "hoje" em São Paulo no formato YYYY-MM-DD. */
export function todayBRT(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}
