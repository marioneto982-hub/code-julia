import { guardedHandler, adminClient, okResponse, errorResponse, corsHeaders } from "../_shared/guardrails.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(guardedHandler("document-engine", async (req) => {
  const supabase = adminClient();

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return errorResponse("No auth header", 401);

  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const token = authHeader.replace("Bearer ", "");
  const { data: claimsData, error: authErr } = await userClient.auth.getClaims(token);
  if (authErr || !claimsData?.claims) return errorResponse("Unauthorized", 401);
  const userId = claimsData.claims.sub as string;

  const { data: profile } = await supabase.from("profiles").select("tenant_id, full_name").eq("user_id", userId).single();
  if (!profile) return errorResponse("No profile", 403);
  const tenantId = profile.tenant_id;

  const body = await req.json();
  const { action } = body;

  // ─── CREATE TEMPLATE ─────────────────────────────────
  if (action === "create_template") {
    const { name, document_type, description, requires_approval, requires_signature, content_html, header_html, footer_html } = body;
    const { data: tmpl, error: e1 } = await supabase.from("document_templates_v2").insert({
      tenant_id: tenantId, name, document_type, description: description || null,
      requires_approval: requires_approval || false, requires_signature: requires_signature || false,
      status: "draft", created_by: userId,
    }).select().single();
    if (e1) throw e1;

    const allContent = `${content_html || ""}${header_html || ""}${footer_html || ""}`;
    const vars = [...new Set((allContent.match(/\{\{([^}]+)\}\}/g) || []).map(v => v.replace(/\{\{|\}\}/g, "").trim()))];

    const { data: ver, error: e2 } = await supabase.from("document_template_versions").insert({
      template_id: tmpl.id, tenant_id: tenantId, version_number: 1,
      content_html: content_html || "", header_html: header_html || null,
      footer_html: footer_html || null, variables_used: vars,
      change_summary: "Versão inicial", created_by: userId,
    }).select().single();
    if (e2) throw e2;

    await supabase.from("document_templates_v2").update({ current_version_id: ver.id }).eq("id", tmpl.id);
    return okResponse({ template: { ...tmpl, current_version_id: ver.id } });
  }

  // ─── UPDATE TEMPLATE VERSION ─────────────────────────
  if (action === "update_template_version") {
    const { template_id, content_html, header_html, footer_html, change_summary } = body;
    const { data: versions } = await supabase.from("document_template_versions")
      .select("version_number").eq("template_id", template_id).order("version_number", { ascending: false }).limit(1);
    const nextVer = (versions?.[0]?.version_number || 0) + 1;

    const allContent = `${content_html || ""}${header_html || ""}${footer_html || ""}`;
    const vars = [...new Set((allContent.match(/\{\{([^}]+)\}\}/g) || []).map(v => v.replace(/\{\{|\}\}/g, "").trim()))];

    const { data: ver, error } = await supabase.from("document_template_versions").insert({
      template_id, tenant_id: tenantId, version_number: nextVer,
      content_html: content_html || "", header_html: header_html || null,
      footer_html: footer_html || null, variables_used: vars,
      change_summary: change_summary || `Versão ${nextVer}`, created_by: userId,
    }).select().single();
    if (error) throw error;

    await supabase.from("document_templates_v2").update({ current_version_id: ver.id, updated_at: new Date().toISOString() }).eq("id", template_id);
    return okResponse({ version: ver });
  }

  // ─── GENERATE DOCUMENT ───────────────────────────────
  if (action === "generate_document") {
    const { template_id, case_id, debt_id, agreement_id, proposal_id, manual_variables } = body;

    const { data: tmpl } = await supabase.from("document_templates_v2").select("*, document_template_versions!document_template_versions_template_id_fkey(*)").eq("id", template_id).single();
    if (!tmpl) throw new Error("Template not found");

    const version = (tmpl.document_template_versions || []).sort((a: any, b: any) => b.version_number - a.version_number)[0];
    if (!version) throw new Error("No template version");

    const { data: caseData } = await supabase.from("collection_cases").select("*, debtors(*)").eq("id", case_id).single();
    if (!caseData) throw new Error("Case not found");
    const debtor = caseData.debtors;

    const { data: debts } = await supabase.from("debts").select("*").eq("debtor_id", caseData.debtor_id).limit(10);

    let agreement = null;
    let installments: any[] = [];
    if (agreement_id) {
      const { data: agr } = await supabase.from("negotiation_agreements").select("*").eq("id", agreement_id).single();
      agreement = agr;
      if (agr) {
        const { data: inst } = await supabase.from("neg_installments").select("*").eq("agreement_id", agreement_id).order("installment_number");
        installments = inst || [];
      }
    }

    const debt = debts?.[0];
    const now = new Date();
    const variables: Record<string, string> = {
      "devedor.nome": debtor?.name || "", "devedor.cpf_cnpj": debtor?.document_number || "",
      "devedor.endereco": [debtor?.address_street, debtor?.address_city, debtor?.address_state].filter(Boolean).join(", "),
      "devedor.cidade": debtor?.address_city || "", "devedor.estado": debtor?.address_state || "",
      "devedor.cep": debtor?.address_zip || "", "devedor.email": debtor?.email || "",
      "devedor.telefone": debtor?.phone_primary || "",
      "divida.valor_original": debt ? `R$ ${Number(debt.original_amount).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "",
      "divida.saldo_atual": debt ? `R$ ${Number(debt.total_amount).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "",
      "divida.vencimento": debt?.due_date || "", "divida.dias_atraso": debt?.days_overdue?.toString() || "0",
      "divida.numero_contrato": debt?.external_reference || "", "divida.origem": debt?.creditor_name || "",
      "sistema.data_geracao": now.toLocaleDateString("pt-BR"), "sistema.hora_geracao": now.toLocaleTimeString("pt-BR"),
      ...(manual_variables || {}),
    };

    if (agreement) {
      variables["acordo.valor_total"] = `R$ ${Number(agreement.agreed_total_value).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
      variables["acordo.desconto_percentual"] = `${agreement.discount_applied || 0}%`;
      variables["acordo.numero_parcelas"] = agreement.total_installments?.toString() || "";
      variables["acordo.valor_parcela"] = `R$ ${Number(agreement.installment_value).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
      variables["acordo.data_formalizacao"] = agreement.formalized_at ? new Date(agreement.formalized_at).toLocaleDateString("pt-BR") : "";

      if (installments.length > 0) {
        let table = '<table style="width:100%;border-collapse:collapse;"><thead><tr><th style="border:1px solid #333;padding:6px;">Nº</th><th style="border:1px solid #333;padding:6px;">Vencimento</th><th style="border:1px solid #333;padding:6px;">Valor</th><th style="border:1px solid #333;padding:6px;">Status</th></tr></thead><tbody>';
        for (const inst of installments) {
          table += `<tr><td style="border:1px solid #ccc;padding:4px;text-align:center;">${inst.installment_number}</td><td style="border:1px solid #ccc;padding:4px;">${new Date(inst.due_date).toLocaleDateString("pt-BR")}</td><td style="border:1px solid #ccc;padding:4px;">R$ ${Number(inst.value).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</td><td style="border:1px solid #ccc;padding:4px;">${inst.status}</td></tr>`;
        }
        table += "</tbody></table>";
        variables["acordo.tabela_parcelas"] = table;
      }
    }

    const substitute = (text: string) => text.replace(/\{\{([^}]+)\}\}/g, (_match, key) => {
      const trimmed = key.trim();
      return variables[trimmed] || `<span style="background:#fef3c7;padding:0 4px;">[DADO NÃO DISPONÍVEL: ${trimmed}]</span>`;
    });

    const finalHtml = `${substitute(version.header_html || "")}${substitute(version.content_html || "")}${substitute(version.footer_html || "")}`;

    const { data: lastDoc } = await supabase.from("generated_documents").select("document_number").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(1);
    const lastNum = lastDoc?.[0]?.document_number ? parseInt(lastDoc[0].document_number.split("-").pop() || "0") : 0;
    const docNumber = `DOC-${now.getFullYear()}-${String(lastNum + 1).padStart(5, "0")}`;

    const initialStatus = tmpl.requires_approval ? "pending_approval" : "draft";
    const { data: doc, error: docErr } = await supabase.from("generated_documents").insert({
      tenant_id: tenantId, document_number: docNumber, template_id, template_version_id: version.id,
      document_type: tmpl.document_type, case_id, debtor_id: caseData.debtor_id,
      debt_id: debt_id || null, agreement_id: agreement_id || null, proposal_id: proposal_id || null,
      status: initialStatus, content_html: finalHtml, variables_snapshot: variables, generated_by: userId,
    }).select().single();
    if (docErr) throw docErr;

    await supabase.from("document_events").insert({
      tenant_id: tenantId, document_id: doc.id, event_type: "generated",
      description: `Documento ${docNumber} gerado a partir do template "${tmpl.name}"`,
      performed_by: userId, performer_type: "human",
      metadata: { template_name: tmpl.name, version: version.version_number },
    });

    return okResponse({ document: doc });
  }

  // ─── APPROVE DOCUMENT ────────────────────────────────
  if (action === "approve_document") {
    const { document_id, notes } = body;
    const { error } = await supabase.from("generated_documents").update({
      status: "approved", approved_by: userId, approved_at: new Date().toISOString(),
      approval_notes: notes || null, updated_at: new Date().toISOString(),
    }).eq("id", document_id).eq("status", "pending_approval");
    if (error) throw error;

    await supabase.from("document_events").insert({
      tenant_id: tenantId, document_id, event_type: "approved",
      description: `Documento aprovado por ${profile.full_name}`, performed_by: userId, performer_type: "human", metadata: { notes },
    });
    return okResponse({ success: true });
  }

  // ─── REFUSE DOCUMENT ─────────────────────────────────
  if (action === "refuse_document") {
    const { document_id, reason } = body;
    if (!reason) throw new Error("Motivo de recusa é obrigatório");

    const { error } = await supabase.from("generated_documents").update({
      status: "refused", refused_by: userId, refused_at: new Date().toISOString(),
      refusal_reason: reason, updated_at: new Date().toISOString(),
    }).eq("id", document_id).eq("status", "pending_approval");
    if (error) throw error;

    await supabase.from("document_events").insert({
      tenant_id: tenantId, document_id, event_type: "refused",
      description: `Documento recusado: ${reason}`, performed_by: userId, performer_type: "human", metadata: { reason },
    });
    return okResponse({ success: true });
  }

  // ─── SEND DOCUMENT ───────────────────────────────────
  if (action === "send_document") {
    const { document_id, channel } = body;
    const { data: doc } = await supabase.from("generated_documents").select("*").eq("id", document_id).single();
    if (!doc) throw new Error("Document not found");
    if (doc.status !== "approved" && doc.status !== "draft") throw new Error("Document must be approved or draft to send");

    const { error } = await supabase.from("generated_documents").update({
      status: "sent", sent_at: new Date().toISOString(), sent_via: channel,
      sent_by: userId, updated_at: new Date().toISOString(),
    }).eq("id", document_id);
    if (error) throw error;

    await supabase.from("case_interactions").insert({
      tenant_id: tenantId, case_id: doc.case_id, channel: channel === "in_person" ? "presential" : channel,
      content: `Documento ${doc.document_number} enviado via ${channel}`,
      emitter_type: "human", emitter_id: userId, emitter_name: profile.full_name,
      content_type: "text", interaction_classification: "document_sent", document_id,
    });

    await supabase.from("document_events").insert({
      tenant_id: tenantId, document_id, event_type: "sent",
      description: `Documento enviado via ${channel}`, performed_by: userId, performer_type: "human", metadata: { channel },
    });
    return okResponse({ success: true });
  }

  // ─── REGISTER SIGNATURE ──────────────────────────────
  if (action === "register_signature") {
    const { document_id, confirmation } = body;
    const { error } = await supabase.from("generated_documents").update({
      status: "signed", signed_at: new Date().toISOString(),
      signed_confirmation: confirmation || null, updated_at: new Date().toISOString(),
    }).eq("id", document_id);
    if (error) throw error;

    await supabase.from("document_events").insert({
      tenant_id: tenantId, document_id, event_type: "signed",
      description: `Assinatura registrada: ${confirmation || "confirmada"}`,
      performed_by: userId, performer_type: "human", metadata: { confirmation },
    });
    return okResponse({ success: true });
  }

  // ─── SUBMIT FOR APPROVAL ─────────────────────────────
  if (action === "submit_for_approval") {
    const { document_id } = body;
    const { error } = await supabase.from("generated_documents").update({
      status: "pending_approval", updated_at: new Date().toISOString(),
    }).eq("id", document_id).eq("status", "draft");
    if (error) throw error;

    await supabase.from("document_events").insert({
      tenant_id: tenantId, document_id, event_type: "submitted_for_approval",
      description: "Documento enviado para aprovação", performed_by: userId, performer_type: "human",
    });
    return okResponse({ success: true });
  }

  return errorResponse(`Unknown action: ${action}`, 400);
}));
