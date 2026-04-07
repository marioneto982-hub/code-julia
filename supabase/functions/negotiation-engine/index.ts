import {
  guardedHandler, adminClient, corsHeaders,
  logStart, logEnd, logError, auditError,
  isDuplicate, duplicateResponse, okResponse, errorResponse,
} from "../_shared/guardrails.ts";

// Use adminClient from guardrails instead of raw credentials at module scope
const sb = adminClient;

function ok(data: unknown) { return okResponse(data); }
function err(msg: string, status = 400) { return errorResponse(msg, status); }

async function getNextAgreementNumber(client: any): Promise<string> {
  const { data } = await client.rpc("nextval", { seq_name: "agreement_number_seq" }).single();
  const num = data ?? Math.floor(Math.random() * 99999);
  const year = new Date().getFullYear();
  return `ACO-${year}-${String(num).padStart(5, "0")}`;
}

Deno.serve(guardedHandler("negotiation-engine", async (req) => {
  const body = await req.json();
  const { action, idempotency_key } = body;
  const client = sb();

  if (!action) return err("Campo obrigatório: action");

  // Idempotency for financial mutations
  const mutatingActions = ['formalize_agreement', 'register_promise', 'register_installment_payment', 'fulfill_promise'];
  if (mutatingActions.includes(action) && idempotency_key) {
    if (await isDuplicate(client, idempotency_key, `negotiation-engine:${action}`)) {
      return duplicateResponse();
    }
  }

  const ctx = { functionName: "negotiation-engine", action, tenantId: body.tenant_id, entityId: body.case_id || body.trail_id };
  logStart(ctx);
  const start = Date.now();

  try {
    // ─── Create / get trail ───
    if (action === "get_or_create_trail") {
      const { case_id, tenant_id, user_id } = body;
      if (!case_id || !tenant_id) return err("case_id e tenant_id são obrigatórios");
      const { data: existing } = await client.from("negotiation_trails").select("*").eq("case_id", case_id).maybeSingle();
      if (existing) { logEnd(ctx, Date.now() - start, true); return ok(existing); }
      const { data: trail, error } = await client.from("negotiation_trails").insert({
        case_id, tenant_id, opened_by: user_id, assigned_to: user_id, status: "in_approach",
      }).select().single();
      if (error) return err(error.message);
      await client.from("negotiation_events").insert({
        tenant_id, trail_id: trail.id, event_type: "trail_opened",
        description: "Trilha de negociação aberta", performed_by: user_id, performer_type: "human",
      });
      logEnd(ctx, Date.now() - start, true);
      return ok(trail);
    }

    // ─── Create proposal ───
    if (action === "create_proposal") {
      const { tenant_id, trail_id, case_id, user_id, ...fields } = body;
      if (!tenant_id || !trail_id || !case_id) return err("tenant_id, trail_id e case_id são obrigatórios");
      const { count } = await client.from("proposals").select("id", { count: "exact", head: true }).eq("trail_id", trail_id);
      const proposalNumber = (count || 0) + 1;

      const { data: policy } = await client.from("collection_policy").select("*").eq("tenant_id", tenant_id).maybeSingle();
      const { data: aiConfig } = await client.from("ai_agent_config").select("*").eq("tenant_id", tenant_id).maybeSingle();

      let isExceptional = false;
      const maxDiscount = fields.modality === "upfront"
        ? (aiConfig?.max_discount_upfront ?? 15)
        : (aiConfig?.max_discount_installment ?? 10);
      const maxInstallments = aiConfig?.max_installments ?? 12;

      if (fields.discount_percent > maxDiscount) isExceptional = true;
      if (fields.installments && fields.installments > maxInstallments) isExceptional = true;

      const approvalStatus = isExceptional ? "pending" : "not_required";
      const status = isExceptional ? "draft" : (fields.status || "draft");

      const { data: proposal, error } = await client.from("proposals").insert({
        tenant_id, trail_id, case_id, proposal_number: proposalNumber,
        modality: fields.modality, original_value: fields.original_value,
        proposed_value: fields.proposed_value, discount_percent: fields.discount_percent,
        entry_value: fields.entry_value, entry_due_date: fields.entry_due_date,
        installments: fields.installments, installment_value: fields.installment_value,
        first_installment_date: fields.first_installment_date,
        installment_interval_days: fields.installment_interval_days || 30,
        valid_until: fields.valid_until, is_exceptional: isExceptional,
        exceptional_justification: fields.exceptional_justification,
        approval_status: approvalStatus, status,
        sent_via: fields.sent_via, created_by: user_id,
      }).select().single();
      if (error) return err(error.message);

      await client.from("negotiation_trails").update({ status: "proposal_sent", last_activity_at: new Date().toISOString() }).eq("id", trail_id);
      await client.from("negotiation_events").insert({
        tenant_id, trail_id, event_type: "proposal_created",
        description: `Proposta #${proposalNumber} criada — ${fields.modality}`,
        reference_id: proposal.id, reference_type: "proposals",
        performed_by: user_id, performer_type: "human",
        metadata: { is_exceptional: isExceptional, proposed_value: fields.proposed_value },
      });

      if (isExceptional) {
        await client.from("negotiation_events").insert({
          tenant_id, trail_id, event_type: "approval_requested",
          description: "Proposta excepcional aguardando aprovação de supervisor",
          reference_id: proposal.id, reference_type: "proposals",
          performer_type: "system",
        });
      }

      logEnd(ctx, Date.now() - start, true);
      return ok({ ...proposal, is_exceptional: isExceptional });
    }

    // ─── Register promise ───
    if (action === "register_promise") {
      const { tenant_id, trail_id, case_id, user_id, ...fields } = body;
      if (!tenant_id || !trail_id || !case_id) return err("tenant_id, trail_id e case_id são obrigatórios");
      if (!fields.promised_value || !fields.promised_date) return err("promised_value e promised_date são obrigatórios");

      const { data: promise, error } = await client.from("payment_promises").insert({
        tenant_id, trail_id, case_id, proposal_id: fields.proposal_id,
        promised_value: fields.promised_value, promised_date: fields.promised_date,
        payment_channel: fields.payment_channel || "boleto",
        confirmation_channel: fields.confirmation_channel || "whatsapp",
        confirmation_transcript: fields.confirmation_transcript,
        boleto_id: fields.boleto_id, registered_by: user_id,
      }).select().single();
      if (error) return err(error.message);

      await client.from("negotiation_trails").update({ status: "promise_registered", last_activity_at: new Date().toISOString() }).eq("id", trail_id);
      await client.from("negotiation_events").insert({
        tenant_id, trail_id, event_type: "promise_registered",
        description: `Promessa de R$ ${fields.promised_value} para ${fields.promised_date}`,
        reference_id: promise.id, reference_type: "payment_promises",
        performed_by: user_id, performer_type: "human",
      });
      logEnd(ctx, Date.now() - start, true);
      return ok(promise);
    }

    // ─── Formalize agreement ───
    if (action === "formalize_agreement") {
      const { tenant_id, trail_id, case_id, proposal_id, user_id, ...fields } = body;
      if (!tenant_id || !trail_id || !case_id || !proposal_id) return err("tenant_id, trail_id, case_id e proposal_id são obrigatórios");

      let agreementNumber: string;
      try {
        agreementNumber = await getNextAgreementNumber(client);
      } catch {
        const year = new Date().getFullYear();
        agreementNumber = `ACO-${year}-${String(Math.floor(Math.random() * 99999)).padStart(5, "0")}`;
      }

      const { data: agreement, error } = await client.from("negotiation_agreements").insert({
        tenant_id, trail_id, case_id, proposal_id,
        agreement_number: agreementNumber,
        modality: fields.modality, original_debt_value: fields.original_debt_value,
        agreed_total_value: fields.agreed_total_value, discount_applied: fields.discount_applied,
        entry_value: fields.entry_value, entry_due_date: fields.entry_due_date,
        total_installments: fields.total_installments, installment_value: fields.installment_value,
        formalized_by: user_id,
      }).select().single();
      if (error) return err(error.message);

      const installments: any[] = [];
      const firstDate = fields.first_installment_date
        ? new Date(fields.first_installment_date)
        : new Date();
      const intervalDays = fields.installment_interval_days || 30;

      for (let i = 0; i < fields.total_installments; i++) {
        const dueDate = new Date(firstDate);
        dueDate.setDate(dueDate.getDate() + i * intervalDays);
        installments.push({
          tenant_id, agreement_id: agreement.id, case_id,
          installment_number: i + 1,
          value: fields.installment_value,
          due_date: dueDate.toISOString().split("T")[0],
          status: "open",
        });
      }

      if (installments.length > 0) {
        await client.from("neg_installments").insert(installments);
      }

      await client.from("negotiation_trails").update({
        status: "agreement_formalized", last_activity_at: new Date().toISOString(),
      }).eq("id", trail_id);
      await client.from("proposals").update({ status: "accepted" }).eq("id", proposal_id);
      await client.from("negotiation_events").insert({
        tenant_id, trail_id, event_type: "agreement_formalized",
        description: `Acordo ${agreementNumber} formalizado — ${fields.total_installments}x de R$ ${fields.installment_value}`,
        reference_id: agreement.id, reference_type: "negotiation_agreements",
        performed_by: user_id, performer_type: "human",
      });

      logEnd(ctx, Date.now() - start, true);
      return ok(agreement);
    }

    // ─── Register installment payment ───
    if (action === "register_installment_payment") {
      const { tenant_id, trail_id, installment_id, user_id, paid_value, paid_at, payment_channel } = body;
      if (!installment_id || !paid_value) return err("installment_id e paid_value são obrigatórios");

      const { error } = await client.from("neg_installments").update({
        status: "paid", paid_value, paid_at: paid_at || new Date().toISOString(),
        payment_channel: payment_channel || "boleto", updated_at: new Date().toISOString(),
      }).eq("id", installment_id);
      if (error) return err(error.message);

      const { data: inst } = await client.from("neg_installments").select("*").eq("id", installment_id).single();
      if (inst) {
        const { data: all } = await client.from("neg_installments").select("id, status").eq("agreement_id", inst.agreement_id);
        const allPaid = all?.every((i: any) => i.status === "paid");
        if (allPaid) {
          await client.from("negotiation_agreements").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", inst.agreement_id);
          if (trail_id) {
            await client.from("negotiation_trails").update({ status: "fully_paid", last_activity_at: new Date().toISOString() }).eq("id", trail_id);
            await client.from("negotiation_events").insert({
              tenant_id, trail_id, event_type: "agreement_completed",
              description: "Acordo concluído — todas as parcelas pagas",
              reference_id: inst.agreement_id, reference_type: "negotiation_agreements",
              performer_type: "system",
            });
          }
        } else {
          const paidCount = all?.filter((i: any) => i.status === "paid").length || 0;
          if (paidCount > 0 && trail_id) {
            await client.from("negotiation_trails").update({ status: "partially_paid", last_activity_at: new Date().toISOString() }).eq("id", trail_id);
          }
        }

        if (trail_id) {
          await client.from("negotiation_events").insert({
            tenant_id, trail_id, event_type: "installment_paid",
            description: `Parcela #${inst.installment_number} paga — R$ ${paid_value}`,
            reference_id: installment_id, reference_type: "neg_installments",
            performed_by: user_id, performer_type: "human",
          });
        }
      }
      logEnd(ctx, Date.now() - start, true);
      return ok({ success: true });
    }

    // ─── Register break ───
    if (action === "register_break") {
      const { tenant_id, trail_id, entity_type, entity_id, reason, user_id } = body;
      if (!entity_type || !entity_id || !reason) return err("entity_type, entity_id e reason são obrigatórios");

      if (entity_type === "promise") {
        await client.from("payment_promises").update({ status: "broken", broken_at: new Date().toISOString(), broken_reason: reason }).eq("id", entity_id);
        await client.from("negotiation_events").insert({
          tenant_id, trail_id, event_type: "promise_broken",
          description: `Promessa quebrada: ${reason}`, reference_id: entity_id, reference_type: "payment_promises",
          performed_by: user_id, performer_type: "human",
        });
      } else if (entity_type === "agreement") {
        await client.from("negotiation_agreements").update({ status: "broken", broken_at: new Date().toISOString(), broken_reason: reason }).eq("id", entity_id);
        await client.from("negotiation_events").insert({
          tenant_id, trail_id, event_type: "agreement_broken",
          description: `Acordo quebrado: ${reason}`, reference_id: entity_id, reference_type: "negotiation_agreements",
          performed_by: user_id, performer_type: "human",
        });
      }
      await client.from("negotiation_trails").update({ status: "broken", last_activity_at: new Date().toISOString() }).eq("id", trail_id);
      await client.from("negotiation_events").insert({
        tenant_id, trail_id, event_type: "collection_reopened",
        description: "Cobrança reaberta automaticamente após quebra",
        performer_type: "system",
      });
      logEnd(ctx, Date.now() - start, true);
      return ok({ success: true });
    }

    // ─── Send proposal ───
    if (action === "send_proposal") {
      const { tenant_id, trail_id, proposal_id, user_id, sent_via } = body;
      if (!proposal_id) return err("proposal_id é obrigatório");
      const { data: proposal } = await client.from("proposals").select("*").eq("id", proposal_id).single();
      if (!proposal) return err("Proposta não encontrada", 404);
      if (proposal.is_exceptional) {
        if (proposal.approval_status !== "approved" || !proposal.approved_approval_id) {
          return err("Proposta excepcional requer aprovação executada antes do envio", 403);
        }
      }
      await client.from("proposals").update({ sent_at: new Date().toISOString(), sent_via, status: "sent" }).eq("id", proposal_id);
      await client.from("negotiation_events").insert({
        tenant_id, trail_id, event_type: "proposal_sent",
        description: `Proposta #${proposal.proposal_number} enviada via ${sent_via}`,
        reference_id: proposal_id, reference_type: "proposals",
        performed_by: user_id, performer_type: "human",
      });
      logEnd(ctx, Date.now() - start, true);
      return ok({ success: true });
    }

    // ─── Approve proposal ───
    if (action === "approve_proposal") {
      const { tenant_id, trail_id, proposal_id, user_id, approved, notes } = body;
      if (!proposal_id) return err("proposal_id é obrigatório");
      const status = approved ? "approved" : "refused";
      await client.from("proposals").update({
        approval_status: status, approved_by: user_id, approved_at: new Date().toISOString(), approval_notes: notes,
        ...(approved ? { approved_approval_id: body.approval_id || null } : {}),
      }).eq("id", proposal_id);
      await client.from("negotiation_events").insert({
        tenant_id, trail_id,
        event_type: approved ? "approval_granted" : "approval_refused",
        description: approved ? "Proposta excepcional aprovada" : `Proposta excepcional recusada: ${notes || ""}`,
        reference_id: proposal_id, reference_type: "proposals",
        performed_by: user_id, performer_type: "human",
      });
      logEnd(ctx, Date.now() - start, true);
      return ok({ success: true });
    }

    // ─── Register objection ───
    if (action === "register_objection") {
      const { tenant_id, trail_id, user_id, objection_type: ot, description } = body;
      if (!ot) return err("objection_type é obrigatório");
      const { data: obj, error } = await client.from("objections").insert({
        tenant_id, trail_id, objection_type: ot, description, registered_by: user_id,
      }).select().single();
      if (error) return err(error.message);
      await client.from("negotiation_events").insert({
        tenant_id, trail_id, event_type: "objection_registered",
        description: `Objeção registrada: ${ot}`, reference_id: obj.id, reference_type: "objections",
        performed_by: user_id, performer_type: "human",
      });
      logEnd(ctx, Date.now() - start, true);
      return ok(obj);
    }

    // ─── Fulfill promise ───
    if (action === "fulfill_promise") {
      const { tenant_id, trail_id, promise_id, user_id, fulfilled_value } = body;
      if (!promise_id || !fulfilled_value) return err("promise_id e fulfilled_value são obrigatórios");
      await client.from("payment_promises").update({
        status: "fulfilled", fulfilled_value, fulfilled_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      }).eq("id", promise_id);
      await client.from("negotiation_events").insert({
        tenant_id, trail_id, event_type: "promise_fulfilled",
        description: `Promessa cumprida — R$ ${fulfilled_value}`, reference_id: promise_id, reference_type: "payment_promises",
        performed_by: user_id, performer_type: "human",
      });
      logEnd(ctx, Date.now() - start, true);
      return ok({ success: true });
    }

    logEnd(ctx, Date.now() - start, false);
    return err("Unknown action: " + action, 400);
  } catch (e: any) {
    logError(ctx, e);
    logEnd(ctx, Date.now() - start, false);
    await auditError(client, ctx, e);
    return okResponse({ ok: false, note: "internal_error_handled", error: String(e) });
  }
}));
