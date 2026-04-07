import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import {
  guardedHandler, adminClient, corsHeaders,
  logStart, logEnd, logError, auditError,
  isDuplicate, duplicateResponse, okResponse, errorResponse,
} from "../_shared/guardrails.ts";

const TRANSITIONS: Record<string, string[]> = {
  draft: ['issued', 'cancelled'],
  issued: ['sent', 'cancelled', 'replaced'],
  sent: ['viewed', 'paid', 'partially_paid', 'overdue', 'cancelled', 'replaced'],
  viewed: ['paid', 'partially_paid', 'overdue', 'cancelled', 'replaced'],
  overdue: ['paid', 'partially_paid', 'cancelled', 'replaced'],
  partially_paid: ['paid', 'cancelled'],
  reissued: ['sent', 'cancelled'],
};

Deno.serve(guardedHandler("boleto-engine", async (req) => {
  const sb = adminClient();
  const body = await req.json();
  const { action, idempotency_key, ...p } = body;

  if (!action) return errorResponse("Campo obrigatório: action");

  // Idempotency for financial mutations
  const mutatingActions = ['create_boleto', 'confirm_payment', 'cancel_boleto', 'reissue_boleto'];
  if (mutatingActions.includes(action) && idempotency_key) {
    if (await isDuplicate(sb, idempotency_key, `boleto-engine:${action}`)) {
      return duplicateResponse();
    }
  }

  const ctx = { functionName: "boleto-engine", action, tenantId: p.tenant_id, entityId: p.boleto_id };
  logStart(ctx);
  const start = Date.now();

  try {
    let result;
    switch (action) {
      case 'create_boleto': result = await createBoleto(sb, p); break;
      case 'issue_boleto': result = await transitionStatus(sb, p.boleto_id, 'issued', p); break;
      case 'send_boleto': result = await sendBoleto(sb, p); break;
      case 'confirm_payment': result = await confirmPayment(sb, p); break;
      case 'cancel_boleto': result = await cancelBoleto(sb, p); break;
      case 'reissue_boleto': result = await reissueBoleto(sb, p); break;
      default: return errorResponse(`Ação desconhecida: ${action}`);
    }

    logEnd(ctx, Date.now() - start, true);
    return okResponse(result);
  } catch (e: any) {
    logError(ctx, e);
    logEnd(ctx, Date.now() - start, false);
    await auditError(sb, ctx, e);
    return errorResponse(e.message, 400);
  }
}));

async function createBoleto(sb: any, p: any) {
  const { case_id, debtor_id, context_type, tenant_id, value, original_value, due_date, issued_by,
    agreement_id, installment_id, promise_id, proposal_id, debt_id,
    interest_value, fine_value, discount_value } = p;

  if (!case_id || !debtor_id || !context_type || !tenant_id || !value || !due_date) {
    throw new Error('Campos obrigatórios: case_id, debtor_id, context_type, tenant_id, value, due_date');
  }

  const contextValidation: Record<string, string[]> = {
    agreement_installment: ['agreement_id', 'installment_id'],
    agreement_entry: ['agreement_id'],
    payment_promise: ['promise_id'],
    upfront_proposal: ['proposal_id'],
    debt_direct: ['debt_id'],
  };
  const required = contextValidation[context_type];
  if (!required) throw new Error(`Tipo de contexto inválido: ${context_type}`);
  for (const f of required) {
    if (!p[f]) throw new Error(`Campo obrigatório para contexto ${context_type}: ${f}`);
  }

  if (context_type === 'agreement_installment' && installment_id) {
    const { data: inst } = await sb.from('case_installments').select('agreement_id, status').eq('id', installment_id).single();
    if (!inst) throw new Error(`Parcela ${installment_id} não encontrada`);
    if (agreement_id && inst.agreement_id !== agreement_id) {
      throw new Error(`Parcela ${installment_id} não pertence ao acordo ${agreement_id}`);
    }
    if (inst.status !== 'open' && inst.status !== 'overdue') {
      throw new Error(`Parcela ${installment_id} não está em status válido para emissão (status: ${inst.status})`);
    }
    const { data: existingBoleto } = await sb.from('boletos')
      .select('id').eq('installment_id', installment_id)
      .not('status', 'in', '("cancelled","replaced","reissued")')
      .maybeSingle();
    if (existingBoleto) {
      throw new Error(`Parcela ${installment_id} já possui boleto ativo (${existingBoleto.id})`);
    }
  }

  const { data: numData, error: numErr } = await sb.rpc('generate_boleto_number', { p_tenant_id: tenant_id });
  if (numErr) throw numErr;

  const ov = original_value || value;
  const iv = interest_value || 0;
  const fv = fine_value || 0;
  const dv = discount_value || 0;
  const finalValue = ov + iv + fv - dv;

  const { data: boleto, error } = await sb.from('boletos').insert({
    boleto_number: numData, case_id, debtor_id, context_type, tenant_id,
    value: finalValue, original_value: ov, interest_value: iv, fine_value: fv, discount_value: dv,
    due_date, issued_by: issued_by || '00000000-0000-0000-0000-000000000000',
    agreement_id: agreement_id || null, installment_id: installment_id || null,
    promise_id: promise_id || null, proposal_id: proposal_id || null, debt_id: debt_id || null,
    status: 'draft',
  }).select().single();
  if (error) throw error;

  await sb.from('boleto_events').insert({
    boleto_id: boleto.id, tenant_id, event_type: 'created',
    description: `Boleto ${numData} criado — R$ ${finalValue.toFixed(2)} venc. ${due_date}`,
    new_status: 'draft', performed_by: issued_by || null, performer_type: 'human',
  });

  return boleto;
}

async function transitionStatus(sb: any, boletoId: string, newStatus: string, p: any) {
  const { data: boleto, error } = await sb.from('boletos').select('*').eq('id', boletoId).single();
  if (error) throw error;

  const allowed = TRANSITIONS[boleto.status] || [];
  if (!allowed.includes(newStatus)) {
    throw new Error(`Transição inválida: ${boleto.status} → ${newStatus}. Permitidas: ${allowed.join(', ')}`);
  }

  const updates: any = { status: newStatus };
  if (newStatus === 'issued') updates.issue_date = new Date().toISOString().split('T')[0];

  await sb.from('boletos').update(updates).eq('id', boletoId);

  await sb.from('boleto_events').insert({
    boleto_id: boletoId, tenant_id: boleto.tenant_id,
    event_type: newStatus as any,
    description: `Status: ${boleto.status} → ${newStatus}`,
    previous_status: boleto.status, new_status: newStatus,
    performed_by: p.performed_by || null, performer_type: 'human',
  });

  return { ...boleto, ...updates };
}

async function sendBoleto(sb: any, p: any) {
  const boleto = await transitionStatus(sb, p.boleto_id, 'sent', p);

  await sb.from('boletos').update({
    sent_at: new Date().toISOString(), sent_via: p.sent_via || 'email', sent_by: p.performed_by || null,
  }).eq('id', p.boleto_id);

  await sb.from('case_interactions').insert({
    case_id: boleto.case_id, tenant_id: boleto.tenant_id,
    channel: p.sent_via || 'email', emitter_type: 'human', emitter_name: 'Sistema',
    content: `Boleto ${boleto.boleto_number} enviado via ${p.sent_via || 'email'}`,
    content_type: 'text', interaction_classification: 'contact_attempt',
    boleto_id: p.boleto_id, created_by: p.performed_by || null,
  });

  return boleto;
}

async function confirmPayment(sb: any, p: any) {
  const { boleto_id, paid_value, paid_at, paid_channel, performed_by, payment_proof_path } = p;
  if (!boleto_id || paid_value === undefined) throw new Error("Campos obrigatórios: boleto_id, paid_value");

  const { data: boleto, error } = await sb.from('boletos').select('*').eq('id', boleto_id).single();
  if (error) throw error;

  const newStatus = paid_value < boleto.value ? 'partially_paid' : 'paid';
  const allowed = TRANSITIONS[boleto.status] || [];
  if (!allowed.includes(newStatus)) throw new Error(`Pagamento inválido no status ${boleto.status}`);

  await sb.from('boletos').update({
    status: newStatus, paid_at: paid_at || new Date().toISOString(),
    paid_value, paid_channel, payment_proof_path: payment_proof_path || null,
  }).eq('id', boleto_id);

  await sb.from('boleto_events').insert({
    boleto_id, tenant_id: boleto.tenant_id,
    event_type: 'payment_confirmed_manually',
    description: `Pagamento R$ ${paid_value} via ${paid_channel}`,
    previous_status: boleto.status, new_status: newStatus,
    performed_by, performer_type: 'human',
    metadata: { paid_value, paid_channel, paid_at },
  });

  if (boleto.installment_id && newStatus === 'paid') {
    await sb.from('neg_installments').update({
      status: 'paid', paid_at: paid_at || new Date().toISOString(), paid_value,
    }).eq('id', boleto.installment_id);
  }
  if (boleto.promise_id && newStatus === 'paid') {
    await sb.from('payment_promises').update({
      status: 'fulfilled', fulfilled_at: paid_at || new Date().toISOString(), fulfilled_value: paid_value,
    }).eq('id', boleto.promise_id);
  }

  return { ...boleto, status: newStatus, paid_value, paid_at };
}

async function cancelBoleto(sb: any, p: any) {
  const { boleto_id, cancellation_reason, performed_by } = p;
  if (!cancellation_reason) throw new Error('Motivo de cancelamento é obrigatório');

  const { data: boleto, error } = await sb.from('boletos').select('*').eq('id', boleto_id).single();
  if (error) throw error;

  const allowed = TRANSITIONS[boleto.status] || [];
  if (!allowed.includes('cancelled')) throw new Error(`Cancelamento inválido no status ${boleto.status}`);

  await sb.from('boletos').update({
    status: 'cancelled', cancelled_at: new Date().toISOString(),
    cancellation_reason, cancelled_by: performed_by,
  }).eq('id', boleto_id);

  await sb.from('boleto_events').insert({
    boleto_id, tenant_id: boleto.tenant_id, event_type: 'cancelled',
    description: `Cancelado: ${cancellation_reason}`,
    previous_status: boleto.status, new_status: 'cancelled',
    performed_by, performer_type: 'human',
  });

  return { ...boleto, status: 'cancelled' };
}

async function reissueBoleto(sb: any, p: any) {
  const { boleto_id, new_due_date, new_value, performed_by, interest_value, fine_value, discount_value } = p;
  const { data: orig, error } = await sb.from('boletos').select('*').eq('id', boleto_id).single();
  if (error) throw error;

  await sb.from('boletos').update({ status: 'replaced' }).eq('id', boleto_id);

  const { data: numData } = await sb.rpc('generate_boleto_number', { p_tenant_id: orig.tenant_id });
  const ov = new_value || orig.original_value;
  const iv = interest_value || 0;
  const fv = fine_value || 0;
  const dv = discount_value || 0;
  const finalValue = ov + iv + fv - dv;

  const { data: newBoleto, error: ie } = await sb.from('boletos').insert({
    boleto_number: numData, case_id: orig.case_id, debtor_id: orig.debtor_id,
    context_type: orig.context_type, tenant_id: orig.tenant_id,
    agreement_id: orig.agreement_id, installment_id: orig.installment_id,
    promise_id: orig.promise_id, proposal_id: orig.proposal_id, debt_id: orig.debt_id,
    status: 'reissued', value: finalValue, original_value: ov,
    interest_value: iv, fine_value: fv, discount_value: dv,
    due_date: new_due_date || orig.due_date,
    issue_date: new Date().toISOString().split('T')[0],
    issued_by: performed_by || orig.issued_by, replaces: boleto_id,
  }).select().single();
  if (ie) throw ie;

  await sb.from('boletos').update({ replaced_by: newBoleto.id }).eq('id', boleto_id);

  await sb.from('boleto_events').insert([
    { boleto_id, tenant_id: orig.tenant_id, event_type: 'replaced' as any,
      description: `Substituído por ${numData}`, previous_status: orig.status, new_status: 'replaced',
      performed_by, performer_type: 'human', metadata: { replaced_by: newBoleto.id } },
    { boleto_id: newBoleto.id, tenant_id: orig.tenant_id, event_type: 'reissued' as any,
      description: `Reemitido a partir de ${orig.boleto_number}`, new_status: 'reissued',
      performed_by, performer_type: 'human', metadata: { replaces: boleto_id } },
  ]);

  return newBoleto;
}
