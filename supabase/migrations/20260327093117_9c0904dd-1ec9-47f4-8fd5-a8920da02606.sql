INSERT INTO public.tenants (id, name)
VALUES ('00000000-0000-0000-0000-000000000001', 'Crédito Ativo')
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.fn_auto_assign_first_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_has_admin BOOLEAN;
  v_tenant_id UUID;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE role = 'super_admin') INTO v_has_admin;
  IF NOT v_has_admin THEN
    SELECT id INTO v_tenant_id FROM public.tenants ORDER BY created_at ASC LIMIT 1;
    IF v_tenant_id IS NOT NULL THEN
      INSERT INTO public.user_roles (user_id, role, tenant_id)
      VALUES (NEW.user_id, 'super_admin', v_tenant_id)
      ON CONFLICT DO NOTHING;
      UPDATE public.profiles SET tenant_id = v_tenant_id WHERE user_id = NEW.user_id AND tenant_id IS NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;