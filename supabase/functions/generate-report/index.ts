import { guardedHandler, adminClient, okResponse, errorResponse, corsHeaders } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(guardedHandler("generate-report", async (req) => {
  const supabase = adminClient();

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("No authorization header", 401);

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: authErr } = await userClient.auth.getClaims(token);
  if (authErr || !claimsData?.claims) return errorResponse("Unauthorized", 401);
  const userId = claimsData.claims.sub as string;

  const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("user_id", userId).single();
  if (!profile?.tenant_id) return errorResponse("No tenant", 403);
  const tenant_id = profile.tenant_id;

  const body = await req.json();
  const { report_type, parameters } = body;
  if (!report_type) return errorResponse("report_type required", 400);

  let reportData: any[] = [];
  const params = parameters || {};

  switch (report_type) {
    case "portfolio_position": {
      const q = supabase.from("collection_cases").select(`
        id, stage, priority, recovery_score, total_current_balance, total_original_value,
        last_contact_at, assigned_to, overdue_days, debtors(name, document_number), portfolios(name)
      `).eq("tenant_id", tenant_id).is("deleted_at", null);
      if (params.portfolio_id) q.eq("portfolio_id", params.portfolio_id);
      const { data } = await q.limit(5000);
      reportData = (data || []).map((c: any) => ({
        case_id: c.id, debtor: c.debtors?.name, document: c.debtors?.document_number,
        portfolio: c.portfolios?.name, stage: c.stage, priority: c.priority,
        original_value: c.total_original_value, current_balance: c.total_current_balance,
        score: c.recovery_score, overdue_days: c.overdue_days,
        last_contact: c.last_contact_at, assigned_to: c.assigned_to,
      }));
      break;
    }
    case "period_production": {
      const from = params.date_from || new Date(Date.now() - 30 * 86400000).toISOString();
      const to = params.date_to || new Date().toISOString();
      const { data: contacts } = await supabase.from("case_contacts").select("*").eq("tenant_id", tenant_id).gte("contacted_at", from).lte("contacted_at", to);
      const { data: agreements } = await supabase.from("negotiation_agreements").select("*").eq("tenant_id", tenant_id).gte("created_at", from).lte("created_at", to);
      const { data: boletos } = await supabase.from("boletos").select("*").eq("tenant_id", tenant_id).eq("status", "paid").gte("paid_at", from).lte("paid_at", to);
      reportData = [{
        period: `${from} — ${to}`, total_contacts: contacts?.length || 0,
        total_agreements: agreements?.length || 0,
        total_recovered: boletos?.reduce((s: number, b: any) => s + (b.paid_value || 0), 0) || 0,
        paid_boletos: boletos?.length || 0,
      }];
      break;
    }
    case "exceptional_agreements": {
      const { data } = await supabase.from("proposals").select("*, negotiation_trails(case_id)")
        .eq("tenant_id", tenant_id).eq("is_exceptional", true).is("deleted_at", null)
        .order("created_at", { ascending: false }).limit(500);
      reportData = data || [];
      break;
    }
    case "aging_analysis": {
      const { data } = await supabase.from("debts").select("days_overdue, total_amount, status, debtors(name)")
        .eq("tenant_id", tenant_id).is("deleted_at", null).neq("status", "quitada");
      const buckets: Record<string, { count: number; value: number }> = {};
      for (const d of data || []) {
        const days = d.days_overdue || 0;
        const bucket = days <= 30 ? "1-30" : days <= 60 ? "31-60" : days <= 90 ? "61-90" : days <= 180 ? "91-180" : days <= 360 ? "181-360" : "360+";
        if (!buckets[bucket]) buckets[bucket] = { count: 0, value: 0 };
        buckets[bucket].count++;
        buckets[bucket].value += d.total_amount || 0;
      }
      reportData = Object.entries(buckets).map(([bucket, v]) => ({ bucket, ...v }));
      break;
    }
    case "approval_audit": {
      const { data } = await supabase.from("approval_requests_v2").select("*").eq("tenant_id", tenant_id)
        .order("created_at", { ascending: false }).limit(1000);
      reportData = data || [];
      break;
    }
    case "contestation_cases": {
      const { data } = await supabase.from("collection_cases").select("*, debtors(name, document_number)")
        .eq("tenant_id", tenant_id).in("stage", ["contestacao", "recusa_de_reconhecimento"]).is("deleted_at", null);
      reportData = data || [];
      break;
    }
    default:
      return errorResponse(`Unknown report_type: ${report_type}`, 400);
  }

  const fileName = `reports/${tenant_id}/${report_type}_${Date.now()}.json`;
  const fileContent = JSON.stringify(reportData, null, 2);
  const blob = new Blob([fileContent], { type: "application/json" });

  const { error: uploadErr } = await supabase.storage.from("documents").upload(fileName, blob, { contentType: "application/json", upsert: false });
  if (uploadErr) throw uploadErr;

  const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
  await supabase.from("report_exports").insert({
    tenant_id, report_type, parameters: params, generated_by: userId, file_path: fileName, file_expires_at: expiresAt,
  });

  await supabase.from("audit_logs").insert({
    tenant_id, entity_type: "report", action: "exp.report_generated",
    action_description: `Report ${report_type} generated with ${reportData.length} records`,
    actor_type: "human", user_id: userId, source: "web_app", criticality: "medium", occurred_at: new Date().toISOString(),
  });

  return okResponse({ success: true, report_type, record_count: reportData.length, file_path: fileName, expires_at: expiresAt, data: reportData });
}));
