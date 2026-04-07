-- ═══════════════════════════════════════════════════════════════
-- Views de segurança: garantem que queries futuras não esqueçam
-- o filtro deleted_at IS NULL
-- ═══════════════════════════════════════════════════════════════

CREATE OR REPLACE VIEW public.v_active_debtors AS
SELECT * FROM public.debtors WHERE deleted_at IS NULL;

CREATE OR REPLACE VIEW public.v_active_cases AS
SELECT * FROM public.collection_cases WHERE deleted_at IS NULL;

CREATE OR REPLACE VIEW public.v_active_debts AS
SELECT * FROM public.debts WHERE deleted_at IS NULL;

-- Grants: mesmas permissões das tabelas base
GRANT SELECT ON public.v_active_debtors TO authenticated, service_role;
GRANT SELECT ON public.v_active_cases TO authenticated, service_role;
GRANT SELECT ON public.v_active_debts TO authenticated, service_role;
