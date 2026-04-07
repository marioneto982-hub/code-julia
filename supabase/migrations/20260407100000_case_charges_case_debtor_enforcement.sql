-- Refinamento: alinhar debtor_id ao case_id (fonte de verdade = collection_cases).
-- Impede inconsistência mesmo se o cliente enviar debtor_id arbitrário (batch parcelado incluído).

CREATE OR REPLACE FUNCTION public.fn_case_charges_enforce_case_debtor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_debtor uuid;
  v_tenant uuid;
BEGIN
  SELECT cc.debtor_id, cc.tenant_id
    INTO v_debtor, v_tenant
  FROM public.collection_cases cc
  WHERE cc.id = NEW.case_id;

  IF v_debtor IS NULL THEN
    RAISE EXCEPTION 'case_charges: case_id inexistente ou inacessível';
  END IF;

  IF v_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'case_charges: tenant_id diverge do caso';
  END IF;

  NEW.debtor_id := v_debtor;
  RETURN NEW;
END;
$$;

CREATE TRIGGER tr_case_charges_enforce_case_debtor
  BEFORE INSERT OR UPDATE OF case_id, tenant_id, debtor_id ON public.case_charges
  FOR EACH ROW EXECUTE FUNCTION public.fn_case_charges_enforce_case_debtor();

COMMENT ON FUNCTION public.fn_case_charges_enforce_case_debtor() IS
  'Garante debtor_id = collection_cases.debtor_id e tenant_id alinhado ao caso. Camada banco.';
