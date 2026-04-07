import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const OAUTH_SCOPES = "https://www.googleapis.com/auth/calendar.events";

function buildOAuthUrl(tenantId: string): string {
  const redirectUri = `${window.location.origin}/oauth/google/callback`;
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: OAUTH_SCOPES,
    access_type: "offline",
    prompt: "consent",
    state: tenantId,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function exchangeCode(code: string, tenantId: string, redirectUri: string) {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;

  const resp = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/google-calendar`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: "exchange_code",
        code,
        tenant_id: tenantId,
        redirect_uri: redirectUri,
      }),
    }
  );
  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ error: "Unknown error" }));
    throw new Error(err.error || "Token exchange failed");
  }
  return resp.json();
}

export function GoogleCalendarCard() {
  const queryClient = useQueryClient();
  const [connecting, setConnecting] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  // Get current tenant_id from profile
  const { data: profile } = useQuery({
    queryKey: ["profile"],
    queryFn: async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      const { data } = await supabase
        .from("profiles")
        .select("tenant_id")
        .eq("user_id", user.id)
        .single();
      return data;
    },
  });

  const tenantId = profile?.tenant_id;

  // Check if Google Calendar is connected
  const { data: tokenRow, isLoading } = useQuery({
    queryKey: ["google_oauth_tokens", tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data } = await supabase
        .from("google_oauth_tokens")
        .select("id, updated_at, token_expiry")
        .eq("tenant_id", tenantId!)
        .maybeSingle();
      return data;
    },
  });

  const isConnected = !!tokenRow;

  // Handle OAuth callback: detect ?code= and state= in URL after Google redirects back
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state"); // tenant_id stored in state
    const error = params.get("error");

    if (error) {
      toast.error(`OAuth cancelado: ${error}`);
      // Clean URL
      window.history.replaceState({}, "", window.location.pathname);
      return;
    }

    if (!code || !state) return;

    const redirectUri = `${window.location.origin}/oauth/google/callback`;

    setConnecting(true);
    exchangeCode(code, state, redirectUri)
      .then(() => {
        toast.success("Google Calendar conectado com sucesso!");
        queryClient.invalidateQueries({ queryKey: ["google_oauth_tokens"] });
      })
      .catch((err) => {
        toast.error(`Erro ao conectar: ${err.message}`);
      })
      .finally(() => {
        setConnecting(false);
        // Clean URL params
        window.history.replaceState({}, "", window.location.pathname);
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleConnect = () => {
    if (!GOOGLE_CLIENT_ID) {
      toast.error("VITE_GOOGLE_CLIENT_ID não configurado. Defina a variável de ambiente.");
      return;
    }
    if (!tenantId) {
      toast.error("Tenant não identificado. Recarregue a página.");
      return;
    }
    window.location.href = buildOAuthUrl(tenantId);
  };

  const handleDisconnect = async () => {
    if (!tenantId || !tokenRow) return;
    setDisconnecting(true);
    try {
      const { error } = await supabase
        .from("google_oauth_tokens")
        .delete()
        .eq("tenant_id", tenantId);
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ["google_oauth_tokens"] });
      toast.success("Google Calendar desconectado.");
    } catch (err: any) {
      toast.error(`Erro ao desconectar: ${err.message}`);
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-3 pb-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50">
          <Calendar className="h-5 w-5 text-blue-600" />
        </div>
        <div className="flex-1">
          <CardTitle className="text-base">Google Calendar</CardTitle>
          <CardDescription className="text-xs">
            Cria eventos de cobrança automaticamente ao registrar promessas de pagamento
          </CardDescription>
        </div>
        {isLoading ? (
          <Badge variant="secondary" className="text-xs">
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
            Verificando...
          </Badge>
        ) : isConnected ? (
          <Badge className="bg-green-100 text-green-800 border-green-200 text-xs">
            <CheckCircle2 className="mr-1 h-3 w-3" />
            Conectado
          </Badge>
        ) : (
          <Badge variant="secondary" className="text-xs text-muted-foreground">
            <XCircle className="mr-1 h-3 w-3" />
            Não conectado
          </Badge>
        )}
      </CardHeader>
      <CardContent className="pt-2">
        <p className="text-xs text-muted-foreground mb-3">
          Quando uma promessa de pagamento é registrada, um evento com lembrete é criado
          automaticamente na agenda do responsável.
        </p>
        {isConnected ? (
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              Atualizado em{" "}
              {tokenRow?.updated_at
                ? new Date(tokenRow.updated_at).toLocaleDateString("pt-BR")
                : "—"}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={handleDisconnect}
              disabled={disconnecting}
            >
              {disconnecting && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
              Desconectar
            </Button>
          </div>
        ) : (
          <Button
            size="sm"
            onClick={handleConnect}
            disabled={connecting || isLoading || !tenantId}
            className="w-full"
          >
            {connecting && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}
            {connecting ? "Conectando..." : "Conectar com Google"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
