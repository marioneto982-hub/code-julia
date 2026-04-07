import { guardedHandler, adminClient, okResponse, errorResponse, activeCorsHeaders } from "../_shared/guardrails.ts";
import { safeDecrypt } from "../_shared/crypto.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

interface IntegrationResult {
  success: boolean;
  message_id?: string;
  data?: Record<string, unknown>;
  error?: string;
  duration_ms: number;
}

// ─── Mock Adapters ───────────────────────────────────────────────

function maskSensitiveFields(payload: Record<string, unknown>, fields: string[]): Record<string, unknown> {
  const masked = { ...payload };
  for (const key of Object.keys(masked)) {
    if (fields.some(f => key.toLowerCase().includes(f))) {
      masked[key] = "[MASKED]";
    }
    if (typeof masked[key] === "object" && masked[key] !== null) {
      masked[key] = maskSensitiveFields(masked[key] as Record<string, unknown>, fields);
    }
  }
  return masked;
}

async function mockSendMessage(params: Record<string, unknown>): Promise<IntegrationResult> {
  const start = Date.now();
  await new Promise(r => setTimeout(r, 200 + Math.random() * 300));
  return {
    success: true,
    message_id: `mock-msg-${crypto.randomUUID().slice(0, 8)}`,
    data: { provider: "mock", channel: params.channel || "whatsapp", to: params.to, status: "delivered", delivered_at: new Date().toISOString() },
    duration_ms: Date.now() - start,
  };
}

async function mockSendEmail(params: Record<string, unknown>): Promise<IntegrationResult> {
  const start = Date.now();
  await new Promise(r => setTimeout(r, 150 + Math.random() * 200));
  return {
    success: true,
    message_id: `mock-email-${crypto.randomUUID().slice(0, 8)}`,
    data: { provider: "mock", to: params.to, subject: params.subject, status: "delivered" },
    duration_ms: Date.now() - start,
  };
}

async function mockEnrichDebtor(params: Record<string, unknown>): Promise<IntegrationResult> {
  const start = Date.now();
  await new Promise(r => setTimeout(r, 300 + Math.random() * 500));
  return {
    success: true,
    data: {
      provider: "mock", cpf_cnpj: params.cpf_cnpj,
      phones: ["(11) 99999-0001", "(11) 99999-0002"],
      emails: ["contato@exemplo.com"],
      address: { street: "Rua Mock, 123", city: "São Paulo", state: "SP", zip: "01000-000" },
      score: Math.floor(Math.random() * 400 + 300),
    },
    duration_ms: Date.now() - start,
  };
}

async function mockIssueBoleto(params: Record<string, unknown>): Promise<IntegrationResult> {
  const start = Date.now();
  await new Promise(r => setTimeout(r, 400 + Math.random() * 300));
  const barcode = `23793.38128 ${Math.random().toString().slice(2, 7)}.${Math.random().toString().slice(2, 7)} ${Math.random().toString().slice(2, 7)}.${Math.random().toString().slice(2, 7)} 1 ${Math.random().toString().slice(2, 16)}`;
  return {
    success: true,
    data: { provider: "mock", boleto_id: params.boleto_id, barcode, digitable_line: barcode.replace(/\s/g, ""), pdf_url: `https://mock-bank.example.com/boletos/${crypto.randomUUID().slice(0, 8)}.pdf`, bank_reference: `MOCK-${Date.now()}`, status: "issued" },
    duration_ms: Date.now() - start,
  };
}

async function mockCreateSignature(params: Record<string, unknown>): Promise<IntegrationResult> {
  const start = Date.now();
  await new Promise(r => setTimeout(r, 500 + Math.random() * 500));
  return {
    success: true,
    data: { provider: "mock", request_id: `mock-sig-${crypto.randomUUID().slice(0, 8)}`, document_id: params.document_id, signers: params.signers, status: "waiting_signatures", signing_url: `https://mock-sign.example.com/sign/${crypto.randomUUID().slice(0, 8)}` },
    duration_ms: Date.now() - start,
  };
}

async function mockSendSMS(params: Record<string, unknown>): Promise<IntegrationResult> {
  const start = Date.now();
  await new Promise(r => setTimeout(r, 100 + Math.random() * 200));
  return {
    success: true,
    message_id: `mock-sms-${crypto.randomUUID().slice(0, 8)}`,
    data: { provider: "mock", to: params.to, status: "delivered" },
    duration_ms: Date.now() - start,
  };
}

const MOCK_METHODS: Record<string, (p: Record<string, unknown>) => Promise<IntegrationResult>> = {
  sendTextMessage: mockSendMessage, sendTemplateMessage: mockSendMessage, sendDocument: mockSendMessage,
  sendEmail: mockSendEmail, sendTemplateEmail: mockSendEmail,
  enrichByCPF: mockEnrichDebtor, enrichByCNPJ: mockEnrichDebtor, findPhones: mockEnrichDebtor, findEmails: mockEnrichDebtor, findAddress: mockEnrichDebtor, getScoreExternal: mockEnrichDebtor,
  issueBoleto: mockIssueBoleto, cancelBoleto: mockIssueBoleto, getBoletoStatus: mockIssueBoleto, getBoletoPDF: mockIssueBoleto,
  createSignatureRequest: mockCreateSignature, getSignatureStatus: mockCreateSignature,
  sendSMS: mockSendSMS, initiateCall: mockSendSMS,
  testConnection: async () => ({ success: true, data: { provider: "mock", message: "Connection test successful" }, duration_ms: 50 }),
};

// ─── Main Handler ────────────────────────────────────────────────

Deno.serve(guardedHandler("integration-hub", async (req) => {
  const supabase = adminClient();

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return errorResponse("Missing authorization", 401);
  }

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, serviceRoleKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) {
    return errorResponse("Unauthorized", 401);
  }

  const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("user_id", user.id).single();
  if (!profile?.tenant_id) {
    return errorResponse("No tenant", 403);
  }
  const tenantId = profile.tenant_id;

  const body = await req.json();
  const { action } = body;

  // ── List configs ──
  if (action === "list_configs") {
    const { data } = await supabase.from("integration_configs").select("*").eq("tenant_id", tenantId).order("integration_type");
    return okResponse({ configs: data || [] });
  }

  // ── Upsert config ──
  if (action === "save_config") {
    const { integration_type, active_adapter, is_mock, max_retries, timeout_seconds, circuit_breaker_threshold, config_params, privacy_mask_fields, status } = body;
    const { data, error } = await supabase.from("integration_configs").upsert({
      tenant_id: tenantId, integration_type, active_adapter: active_adapter || "mock", is_mock: is_mock ?? true,
      max_retries: max_retries ?? 3, timeout_seconds: timeout_seconds ?? 30, circuit_breaker_threshold: circuit_breaker_threshold ?? 5,
      config_params: config_params || {}, privacy_mask_fields: privacy_mask_fields || ["phone", "cpf", "email"],
      status: status || "inactive", updated_by: user.id, updated_at: new Date().toISOString(),
    }, { onConflict: "tenant_id,integration_type" }).select().single();
    if (error) throw error;
    return okResponse({ config: data });
  }

  // ── Reset circuit breaker ──
  if (action === "reset_circuit_breaker") {
    const { integration_type } = body;
    const { error } = await supabase.from("integration_configs").update({
      status: "active", consecutive_failures: 0, circuit_breaker_open_until: null, updated_by: user.id, updated_at: new Date().toISOString(),
    }).eq("tenant_id", tenantId).eq("integration_type", integration_type);
    if (error) throw error;
    return okResponse({ success: true });
  }

  // ── Execute integration method ──
  if (action === "execute") {
    const { integration_type, method, params, case_id, debtor_id, reference_entity_type, reference_entity_id } = body;

    const { data: config } = await supabase.from("integration_configs").select("*").eq("tenant_id", tenantId).eq("integration_type", integration_type).single();

    const effectiveConfig = config || {
      active_adapter: "mock", is_mock: true, max_retries: 3, timeout_seconds: 30,
      circuit_breaker_threshold: 5, status: "inactive", privacy_mask_fields: ["phone", "cpf", "email"],
    };

    // Check circuit breaker
    if (effectiveConfig.status === "circuit_open") {
      const openUntil = effectiveConfig.circuit_breaker_open_until ? new Date(effectiveConfig.circuit_breaker_open_until) : null;
      if (openUntil && openUntil > new Date()) {
        const logNumber = await supabase.rpc("generate_integration_log_number", { p_tenant_id: tenantId });
        await supabase.from("integration_logs").insert({
          log_number: logNumber.data, tenant_id: tenantId, integration_type, adapter_used: effectiveConfig.active_adapter,
          is_mock: effectiveConfig.is_mock, method_called: method, status: "circuit_open", max_retries: effectiveConfig.max_retries,
          triggered_by: user.id, triggered_by_type: "human", edge_function_name: "integration-hub", occurred_at: new Date().toISOString(),
          error_message: `Circuit breaker open until ${openUntil.toISOString()}`, error_category: "provider_error",
          case_id, debtor_id, reference_entity_type, reference_entity_id,
        });
        return new Response(JSON.stringify({
          error: "Circuit breaker aberto. Integração temporariamente desabilitada.",
          circuit_open_until: openUntil.toISOString(),
        }), { status: 503, headers: { ...activeCorsHeaders(), "Content-Type": "application/json" } });
      }
    }

    const mockFn = MOCK_METHODS[method];
    if (!mockFn) {
      return errorResponse(`Unknown method: ${method}`, 400);
    }

    let result: IntegrationResult;
    try {
      result = await mockFn(params || {});
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Unknown error";
      result = { success: false, error: errMsg, duration_ms: 0 };
    }

    const maskFields = effectiveConfig.privacy_mask_fields || ["phone", "cpf", "email"];
    const maskedRequest = params ? maskSensitiveFields(params, maskFields) : null;
    const maskedResponse = result.data ? maskSensitiveFields(result.data as Record<string, unknown>, maskFields) : null;

    const logNumResult = await supabase.rpc("generate_integration_log_number", { p_tenant_id: tenantId });
    const logNumber = logNumResult.data;

    await supabase.from("integration_logs").insert({
      log_number: logNumber, tenant_id: tenantId, integration_type, adapter_used: effectiveConfig.active_adapter,
      is_mock: effectiveConfig.is_mock, method_called: method, status: result.success ? "success" : "failed",
      duration_ms: result.duration_ms, max_retries: effectiveConfig.max_retries, request_payload: maskedRequest,
      response_payload: maskedResponse, error_message: result.error || null, error_category: result.success ? null : "provider_error",
      triggered_by: user.id, triggered_by_type: "human", edge_function_name: "integration-hub", occurred_at: new Date().toISOString(),
      case_id, debtor_id, reference_entity_type, reference_entity_id,
    });

    if (config) {
      if (result.success) {
        await supabase.from("integration_configs").update({
          consecutive_failures: 0, last_success_at: new Date().toISOString(), status: "active", circuit_breaker_open_until: null,
        }).eq("id", config.id);
      } else {
        const newFailures = (config.consecutive_failures || 0) + 1;
        const updates: Record<string, unknown> = {
          consecutive_failures: newFailures, last_failure_at: new Date().toISOString(), last_failure_error: result.error,
        };
        if (newFailures >= effectiveConfig.circuit_breaker_threshold) {
          updates.status = "circuit_open";
          updates.circuit_breaker_open_until = new Date(Date.now() + 15 * 60 * 1000).toISOString();
        }
        await supabase.from("integration_configs").update(updates).eq("id", config.id);
      }
    }

    return okResponse({ success: result.success, message_id: result.message_id, data: result.data, error: result.error, log_number: logNumber });
  }

  // ── List logs ──
  if (action === "list_logs") {
    const { page = 1, per_page = 50, integration_type, status: logStatus, is_mock: logMock, case_id, search } = body;
    let query = supabase.from("integration_logs").select("*", { count: "exact" })
      .eq("tenant_id", tenantId).order("occurred_at", { ascending: false }).range((page - 1) * per_page, page * per_page - 1);

    if (integration_type) query = query.eq("integration_type", integration_type);
    if (logStatus) query = query.eq("status", logStatus);
    if (logMock !== undefined) query = query.eq("is_mock", logMock);
    if (case_id) query = query.eq("case_id", case_id);
    if (search) query = query.or(`log_number.ilike.%${search}%,method_called.ilike.%${search}%,error_message.ilike.%${search}%`);

    const { data, error, count } = await query;
    if (error) throw error;
    return okResponse({ logs: data || [], total: count || 0 });
  }

  // ── Get log stats ──
  if (action === "log_stats") {
    const { data: logs } = await supabase.from("integration_logs").select("status, is_mock, integration_type")
      .eq("tenant_id", tenantId).gte("occurred_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

    const total = logs?.length || 0;
    const success = logs?.filter(l => l.status === "success").length || 0;
    const failed = logs?.filter(l => l.status === "failed").length || 0;
    const retrying = logs?.filter(l => l.status === "retrying").length || 0;
    const mock = logs?.filter(l => l.is_mock).length || 0;
    const real = total - mock;

    const { data: configs } = await supabase.from("integration_configs").select("integration_type, status")
      .eq("tenant_id", tenantId).eq("status", "circuit_open");

    return okResponse({
      total, success, failed, retrying, mock, real,
      success_rate: total > 0 ? Math.round((success / total) * 100) : 0,
      circuit_breakers_open: configs?.length || 0,
    });
  }

  // ── Test connection ──
  if (action === "test_connection") {
    const { integration_type } = body;
    const result = await MOCK_METHODS.testConnection({});
    const logNumResult = await supabase.rpc("generate_integration_log_number", { p_tenant_id: tenantId });
    await supabase.from("integration_logs").insert({
      log_number: logNumResult.data, tenant_id: tenantId, integration_type, adapter_used: "mock", is_mock: true,
      method_called: "testConnection", status: "success", duration_ms: result.duration_ms, max_retries: 0,
      triggered_by: user.id, triggered_by_type: "human", edge_function_name: "integration-hub", occurred_at: new Date().toISOString(),
    });
    return okResponse({ success: true, message: "Conexão testada com sucesso (mock)" });
  }

  // ── Test Asaas (real) ──
  if (action === "test_asaas") {
    const start = Date.now();
    try {
      const providedApiKey = typeof body.api_key === "string" ? body.api_key.trim() : "";
      let apiKey = providedApiKey;
      let ambiente = body.ambiente === "producao" ? "producao" : "sandbox";
      let credentialSource: "provided" | "stored" = providedApiKey ? "provided" : "stored";

      if (!apiKey) {
        const { data: config, error: cfgErr } = await supabase
          .from("tenant_payment_config")
          .select("api_key_encrypted, ambiente, ativo")
          .eq("tenant_id", tenantId)
          .eq("ativo", true)
          .single();

        if (cfgErr || !config) {
          return okResponse({
            success: false,
            detail: "Nenhuma config Asaas ativa para este tenant",
            duration_ms: Date.now() - start,
            credential_source: credentialSource,
          });
        }

        apiKey = await safeDecrypt(supabase, config.api_key_encrypted, "integration-hub:test_asaas");
        ambiente = config.ambiente === "producao" ? "producao" : "sandbox";
        credentialSource = "stored";
      }

      const baseUrl = ambiente === "producao"
        ? "https://api.asaas.com/v3"
        : "https://sandbox.asaas.com/api/v3";

      const res = await fetch(`${baseUrl}/finance/balance`, {
        headers: { access_token: apiKey },
      });

      if (!res.ok) {
        const text = await res.text();
        return okResponse({
          success: false,
          detail: `Asaas HTTP ${res.status}: ${text}`,
          duration_ms: Date.now() - start,
          credential_source: credentialSource,
          ambiente,
        });
      }

      const saldo = await res.json();
      return okResponse({
        success: true,
        saldo,
        duration_ms: Date.now() - start,
        credential_source: credentialSource,
        ambiente,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return okResponse({ success: false, detail: msg, duration_ms: Date.now() - start });
    }
  }

  return errorResponse(`Unknown action: ${action}`, 400);
}));
