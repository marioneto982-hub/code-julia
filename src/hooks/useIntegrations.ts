import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// ─── Types ───────────────────────────────────────────────────────

export type IntegrationType =
  | "messaging_whatsapp"
  | "messaging_email"
  | "telephony"
  | "data_enrichment"
  | "boleto_generation"
  | "electronic_signature";

export type IntegrationStatus = "active" | "inactive" | "circuit_open" | "error";
export type LogStatus = "success" | "failed" | "timeout" | "circuit_open" | "retrying";

export interface IntegrationConfig {
  id: string;
  tenant_id: string;
  integration_type: IntegrationType;
  active_adapter: string;
  status: IntegrationStatus;
  is_mock: boolean;
  max_retries: number;
  timeout_seconds: number;
  circuit_breaker_threshold: number;
  circuit_breaker_open_until: string | null;
  consecutive_failures: number;
  last_success_at: string | null;
  last_failure_at: string | null;
  last_failure_error: string | null;
  config_params: Record<string, unknown> | null;
  privacy_mask_fields: string[];
  credentials_configured: boolean;
  webhook_url: string | null;
  webhook_verified: boolean;
  updated_at: string;
}

export interface IntegrationLog {
  id: string;
  log_number: string;
  integration_type: string;
  adapter_used: string;
  is_mock: boolean;
  method_called: string;
  status: LogStatus;
  http_status_code: number | null;
  duration_ms: number | null;
  retry_count: number;
  max_retries: number;
  request_payload: Record<string, unknown> | null;
  response_payload: Record<string, unknown> | null;
  error_code: string | null;
  error_message: string | null;
  error_category: string | null;
  case_id: string | null;
  debtor_id: string | null;
  reference_entity_type: string | null;
  reference_entity_id: string | null;
  triggered_by: string | null;
  triggered_by_type: string;
  occurred_at: string;
}

// ─── Constants ───────────────────────────────────────────────────

export const INTEGRATION_TYPES: Record<IntegrationType, { label: string; icon: string; description: string }> = {
  messaging_whatsapp: { label: "WhatsApp Business", icon: "MessageCircle", description: "Mensageria via WhatsApp Business API" },
  messaging_email: { label: "E-mail Transacional", icon: "Mail", description: "Envio de e-mails transacionais" },
  telephony: { label: "Telefonia / SMS", icon: "Phone", description: "Chamadas telefônicas e SMS" },
  data_enrichment: { label: "Enriquecimento Cadastral", icon: "Search", description: "Consulta e validação de dados cadastrais" },
  boleto_generation: { label: "Geração de Boletos", icon: "Receipt", description: "Emissão e gestão de boletos bancários" },
  electronic_signature: { label: "Assinatura Eletrônica", icon: "PenTool", description: "Assinatura digital de documentos" },
};

export const ADAPTERS: Record<IntegrationType, { id: string; label: string }[]> = {
  messaging_whatsapp: [
    { id: "mock", label: "Mock (Desenvolvimento)" },
    { id: "zapi", label: "Z-API WhatsApp" },
    { id: "meta_whatsapp", label: "Meta WhatsApp Cloud API" },
    { id: "twilio_whatsapp", label: "Twilio WhatsApp" },
    { id: "infobip_whatsapp", label: "Infobip" },
    { id: "zenvia_whatsapp", label: "Zenvia" },
  ],
  messaging_email: [
    { id: "mock", label: "Mock (Desenvolvimento)" },
    { id: "resend", label: "Resend" },
    { id: "sendgrid", label: "SendGrid" },
    { id: "postmark", label: "Postmark" },
    { id: "ses", label: "Amazon SES" },
  ],
  telephony: [
    { id: "mock", label: "Mock (Desenvolvimento)" },
    { id: "twilio_voice", label: "Twilio Voice + SMS" },
    { id: "vonage", label: "Vonage (Nexmo)" },
    { id: "totalvoice", label: "TotalVoice" },
    { id: "zenvia_sms", label: "Zenvia SMS" },
  ],
  data_enrichment: [
    { id: "mock", label: "Mock (Desenvolvimento)" },
    { id: "serpro", label: "Serpro / Receita Federal" },
    { id: "bigdatacorp", label: "BigDataCorp" },
    { id: "quod", label: "Quod" },
    { id: "assertiva", label: "Assertiva" },
  ],
  boleto_generation: [
    { id: "mock", label: "Mock (Desenvolvimento)" },
    { id: "iugu", label: "Iugu" },
    { id: "pagar_me", label: "Pagar.me" },
    { id: "gerencianet", label: "Gerencianet / Efí" },
    { id: "banco_brasil", label: "Banco do Brasil" },
    { id: "bradesco", label: "Bradesco" },
  ],
  electronic_signature: [
    { id: "mock", label: "Mock (Desenvolvimento)" },
    { id: "docusign", label: "DocuSign" },
    { id: "clicksign", label: "ClickSign" },
    { id: "d4sign", label: "D4Sign" },
    { id: "autentique", label: "Autentique" },
  ],
};

export const STATUS_CONFIG: Record<IntegrationStatus, { label: string; color: string }> = {
  active: { label: "Ativo", color: "bg-green-100 text-green-800" },
  inactive: { label: "Inativo", color: "bg-muted text-muted-foreground" },
  circuit_open: { label: "Circuit Aberto", color: "bg-red-100 text-red-800" },
  error: { label: "Erro", color: "bg-destructive/10 text-destructive" },
};

export const LOG_STATUS_CONFIG: Record<LogStatus, { label: string; color: string }> = {
  success: { label: "Sucesso", color: "bg-green-100 text-green-800" },
  failed: { label: "Falhou", color: "bg-destructive/10 text-destructive" },
  timeout: { label: "Timeout", color: "bg-amber-100 text-amber-800" },
  circuit_open: { label: "Circuit Aberto", color: "bg-red-100 text-red-800" },
  retrying: { label: "Retentando", color: "bg-blue-100 text-blue-800" },
};

// ─── Hooks ───────────────────────────────────────────────────────

async function callIntegrationHub(action: string, payload: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke("integration-hub", {
    body: { action, ...payload },
  });
  if (error) throw error;
  return data;
}

export function useIntegrationConfigs() {
  return useQuery({
    queryKey: ["integration-configs"],
    queryFn: async () => {
      const res = await callIntegrationHub("list_configs");
      return (res.configs || []) as IntegrationConfig[];
    },
  });
}

export function useIntegrationLogs(filters: {
  page?: number;
  per_page?: number;
  integration_type?: string;
  status?: string;
  is_mock?: boolean;
  search?: string;
} = {}) {
  return useQuery({
    queryKey: ["integration-logs", filters],
    queryFn: async () => {
      const res = await callIntegrationHub("list_logs", filters);
      return { logs: (res.logs || []) as IntegrationLog[], total: res.total as number };
    },
  });
}

export function useIntegrationStats() {
  return useQuery({
    queryKey: ["integration-stats"],
    queryFn: async () => callIntegrationHub("log_stats"),
    refetchInterval: 60_000,
  });
}

export function useIntegrationMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ action, ...payload }: { action: string; [key: string]: unknown }) => {
      return callIntegrationHub(action, payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["integration-configs"] });
      qc.invalidateQueries({ queryKey: ["integration-logs"] });
      qc.invalidateQueries({ queryKey: ["integration-stats"] });
    },
  });
}
