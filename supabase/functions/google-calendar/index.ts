import { guardedHandler, adminClient, okResponse, errorResponse } from "../_shared/guardrails.ts";

const GOOGLE_CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID")!;
const GOOGLE_CLIENT_SECRET = Deno.env.get("GOOGLE_CLIENT_SECRET")!;

async function refreshAccessToken(refreshToken: string): Promise<{ access_token: string; expires_in: number } | null> {
  const resp = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!resp.ok) {
    console.error("Token refresh failed:", resp.status, await resp.text());
    return null;
  }
  return resp.json();
}

async function getAccessToken(tenantId: string): Promise<string | null> {
  const sb = adminClient();
  const { data: tokenRow } = await sb
    .from("google_oauth_tokens")
    .select("*")
    .eq("tenant_id", tenantId)
    .single();

  if (!tokenRow) return null;

  const expiry = new Date(tokenRow.token_expiry).getTime();
  if (Date.now() < expiry - 300000) {
    return tokenRow.access_token;
  }

  const refreshed = await refreshAccessToken(tokenRow.refresh_token);
  if (!refreshed) return null;

  const newExpiry = new Date(Date.now() + refreshed.expires_in * 1000).toISOString();
  await sb.from("google_oauth_tokens").update({
    access_token: refreshed.access_token,
    token_expiry: newExpiry,
    updated_at: new Date().toISOString(),
  }).eq("id", tokenRow.id);

  return refreshed.access_token;
}

async function createCalendarEvent(
  accessToken: string,
  calendarId: string,
  event: { title: string; description: string; date: string; reminderMinutes: number[] }
): Promise<any> {
  const resp = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        summary: event.title,
        description: event.description,
        start: { date: event.date },
        end: { date: event.date },
        reminders: {
          useDefault: false,
          overrides: event.reminderMinutes.map((m) => ({ method: "popup", minutes: m })),
        },
      }),
    }
  );
  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Calendar API error: ${resp.status} — ${err}`);
  }
  return resp.json();
}

Deno.serve(guardedHandler("google-calendar", async (req) => {
  const body = await req.json();
  const { action, tenant_id, promise_id, debtor_name, debt_value, promised_date, debt_details, case_id } = body;

  if (action === "create_event") {
    if (!tenant_id || !debtor_name || !debt_value || !promised_date) {
      return errorResponse("Missing required fields", 400);
    }

    const accessToken = await getAccessToken(tenant_id);
    if (!accessToken) {
      return errorResponse("Google Calendar not configured. Configure OAuth tokens first.", 400);
    }

    const sb = adminClient();
    const { data: tokenRow } = await sb
      .from("google_oauth_tokens")
      .select("calendar_id")
      .eq("tenant_id", tenant_id)
      .single();

    const calendarId = tokenRow?.calendar_id || "primary";

    const title = `Cobrança ${debtor_name} - R$ ${Number(debt_value).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
    const description = `DADOS DA DÍVIDA:\n\nDevedor: ${debtor_name}\nValor: R$ ${Number(debt_value).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}\n${debt_details || ""}\n\nData combinada para pagamento: ${promised_date}\nCaso ID: ${case_id || "N/A"}`;

    const event = await createCalendarEvent(accessToken, calendarId, {
      title,
      description,
      date: promised_date,
      reminderMinutes: [1440, 0],
    });

    if (promise_id) {
      await sb.from("case_promises").update({ google_calendar_event_id: event.id }).eq("id", promise_id);
    }

    return okResponse({ success: true, event_id: event.id });
  }

  if (action === "exchange_code") {
    const { code, redirect_uri } = body;
    if (!code || !tenant_id) {
      return errorResponse("Missing code or tenant_id", 400);
    }

    const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirect_uri || `${Deno.env.get("SUPABASE_URL")}/functions/v1/google-calendar`,
      }),
    });

    if (!tokenResp.ok) {
      const err = await tokenResp.text();
      return errorResponse(`Token exchange failed: ${err}`, 400);
    }

    const tokens = await tokenResp.json();
    const sb = adminClient();

    await sb.from("google_oauth_tokens").upsert({
      tenant_id,
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      token_expiry: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    }, { onConflict: "tenant_id" });

    return okResponse({ success: true });
  }

  return errorResponse(`Unknown action: ${action}`, 400);
}));
