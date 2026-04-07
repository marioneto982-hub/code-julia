-- audit_logs.entity_id é UUID; o trigger usava NEW.id::text → SQLSTATE 42804 ao arquivar carteira
-- (soft_delete_collection_cases dispara fn_cancel_automations_on_case_close por linha).

CREATE OR REPLACE FUNCTION public.fn_cancel_automations_on_case_close()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NEW.stage IN ('encerrado_sem_recuperacao', 'encerrado_com_recuperacao')
     AND OLD.stage NOT IN ('encerrado_sem_recuperacao', 'encerrado_com_recuperacao') THEN
    UPDATE public.rule_executions
    SET status = 'cancelled'::public.rule_execution_status,
        cancellation_reason = 'case_closed'
    WHERE case_id = NEW.id
      AND status IN (
        'scheduled'::public.rule_execution_status,
        'pending_approval'::public.rule_execution_status
      );

    UPDATE public.scheduled_messages
    SET status = 'cancelled'::public.scheduled_message_status
    WHERE case_id = NEW.id
      AND status = 'pending'::public.scheduled_message_status;

    UPDATE public.ai_sessions
    SET
      status = 'completed'::public.ai_session_status,
      ended_at = COALESCE(ended_at, now())
    WHERE case_id = NEW.id
      AND status IN (
        'active'::public.ai_session_status,
        'handed_off'::public.ai_session_status
      );

    UPDATE public.boletos
    SET
      status = 'cancelled'::public.boleto_v2_status,
      cancellation_reason = 'case_closed',
      cancelled_at = now(),
      updated_at = now()
    WHERE case_id = NEW.id
      AND status IN (
        'draft'::public.boleto_v2_status,
        'issued'::public.boleto_v2_status
      );

    INSERT INTO public.automation_blocks (tenant_id, target_type, target_id, reason, channel)
    VALUES (
      NEW.tenant_id,
      'case'::public.block_target_type,
      NEW.id,
      'Case closed: ' || NEW.stage::text,
      'all'::public.block_channel
    );

    INSERT INTO public.audit_logs (
      tenant_id,
      entity_type,
      entity_id,
      case_id,
      action,
      action_description,
      actor_type,
      source,
      criticality
    )
    VALUES (
      NEW.tenant_id,
      'case',
      NEW.id,
      NEW.id,
      'case.closed',
      'Case closed with stage ' || NEW.stage::text || '. All automations cancelled.',
      'system',
      'trigger',
      'high'
    );
  END IF;
  RETURN NEW;
END;
$$;
