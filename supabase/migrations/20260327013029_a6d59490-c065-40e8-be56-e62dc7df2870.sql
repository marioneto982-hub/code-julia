
-- Fix interest_fee_config: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can manage fee config" ON public.interest_fee_config;
CREATE POLICY "Tenant access interest_fee_config" ON public.interest_fee_config
  FOR ALL USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

-- Fix outbound_webhook_configs: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can manage webhook_configs" ON public.outbound_webhook_configs;
CREATE POLICY "Tenant access outbound_webhook_configs" ON public.outbound_webhook_configs
  FOR ALL USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

-- Fix outbound_webhook_deliveries: restrict via config
DROP POLICY IF EXISTS "Authenticated users can manage webhook_deliveries" ON public.outbound_webhook_deliveries;
CREATE POLICY "Tenant access outbound_webhook_deliveries" ON public.outbound_webhook_deliveries
  FOR ALL USING (config_id IN (
    SELECT id FROM public.outbound_webhook_configs WHERE company_id IN (
      SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()
    )
  ));

-- Fix debtor_restrictions UPDATE: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can update restrictions" ON public.debtor_restrictions;
CREATE POLICY "Tenant update restrictions" ON public.debtor_restrictions
  FOR UPDATE USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

-- Fix debtor_restrictions INSERT: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can insert restrictions" ON public.debtor_restrictions;
CREATE POLICY "Tenant insert restrictions" ON public.debtor_restrictions
  FOR INSERT WITH CHECK (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

-- Fix debtor_channel_optouts UPDATE: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can update optouts" ON public.debtor_channel_optouts;
CREATE POLICY "Tenant update optouts" ON public.debtor_channel_optouts
  FOR UPDATE USING (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));

-- Fix debtor_channel_optouts INSERT: restrict to tenant
DROP POLICY IF EXISTS "Authenticated users can insert optouts" ON public.debtor_channel_optouts;
CREATE POLICY "Tenant insert optouts" ON public.debtor_channel_optouts
  FOR INSERT WITH CHECK (company_id IN (SELECT tenant_id FROM public.profiles WHERE user_id = auth.uid()));
