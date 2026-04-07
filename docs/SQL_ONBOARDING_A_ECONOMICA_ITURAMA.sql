-- ============================================================
-- ONBOARDING: A Econômica Iturama
-- CNPJ: 49.848.394/0001-21
-- Data: 2026-03-30
-- ============================================================
-- INSTRUÇÕES:
--   1. Abra o SQL Editor do Lovable Cloud
--   2. Cole este script INTEIRO
--   3. Execute
--   4. Anote o tenant_id retornado na primeira query
--   5. Depois faça signup no sistema com seu email
--   6. Execute o BLOCO 2 com o user_id do signup
-- ============================================================


------------------------------------------------------------
-- BLOCO 1: Criar Tenant + Carteira + Configurações
-- Execute este bloco PRIMEIRO
------------------------------------------------------------

-- 1.1 Criar o tenant da A Econômica Iturama
INSERT INTO public.tenants (id, name, cnpj, email, phone, status, settings)
VALUES (
  gen_random_uuid(),
  'A Econômica Iturama',
  '49848394000121',
  'marioneto982@hotmail.com',
  '5564999955136',
  'active',
  jsonb_build_object(
    'razao_social',   'A ECONÔMICA SUPERMERCADOS ITURAMA LTDA',
    'nome_fantasia',  'A Econômica',
    'cidade',         'Iturama',
    'estado',         'MG',
    'cep',            '38280000',
    'max_contacts_per_day', 3,
    'min_contact_interval_hours', 24,
    'enabled_channels', '["whatsapp"]'::jsonb,
    'horario_inicio',  '08:00',
    'horario_fim',     '20:00',
    'timezone',        'America/Sao_Paulo'
  )
)
RETURNING id, name, cnpj;
-- ATENÇÃO: ANOTE O ID RETORNADO — é o tenant_id que vai usar em tudo abaixo


-- 1.2 Criar a carteira de cobrança
-- ATENÇÃO: SUBSTITUA 'TENANT_ID_AQUI' pelo id retornado acima
INSERT INTO public.portfolios (id, tenant_id, name, description, creditor_name, creditor_document, status)
VALUES (
  gen_random_uuid(),
  'TENANT_ID_AQUI',  -- COLE O TENANT_ID AQUI
  'Devedores A Econômica Iturama',
  'Carteira principal de cobrança da loja Iturama',
  'A Econômica Supermercados',
  '49848394000121',
  'ativa'
)
RETURNING id, name;
-- ATENÇÃO: ANOTE O ID RETORNADO — é o portfolio_id para importação


-- 1.3 Criar configuração de pagamento (Asaas sandbox)
-- A API key será preenchida depois pela tela /settings/payments
INSERT INTO public.tenant_payment_config (tenant_id, gateway, ambiente, ativo)
VALUES (
  'TENANT_ID_AQUI',  -- COLE O TENANT_ID AQUI
  'asaas',
  'sandbox',
  true
)
ON CONFLICT (tenant_id, gateway) DO NOTHING;


-- 1.4 Criar configuração de ZapSign (vazia, preenchida depois pela UI)
INSERT INTO public.tenant_zapsign_config (tenant_id, ativo)
VALUES (
  'TENANT_ID_AQUI',  -- COLE O TENANT_ID AQUI
  true
)
ON CONFLICT (tenant_id) DO NOTHING;


-- 1.5 Criar configurações padrão do tenant
INSERT INTO public.tenant_settings (tenant_id, key, value)
VALUES
  ('TENANT_ID_AQUI', 'ai_agent_enabled', '"true"'),
  ('TENANT_ID_AQUI', 'ai_agent_name', '"Júlia"'),
  ('TENANT_ID_AQUI', 'ai_max_rounds', '5'),
  ('TENANT_ID_AQUI', 'ai_max_discount_percent', '30'),
  ('TENANT_ID_AQUI', 'ai_max_installments', '12'),
  ('TENANT_ID_AQUI', 'ai_escalation_threshold', '3'),
  ('TENANT_ID_AQUI', 'company_name', '"A Econômica Supermercados"'),
  ('TENANT_ID_AQUI', 'company_greeting', '"Olá! Aqui é a Júlia, assistente da A Econômica."'),
  ('TENANT_ID_AQUI', 'contact_start_hour', '8'),
  ('TENANT_ID_AQUI', 'contact_end_hour', '20'),
  ('TENANT_ID_AQUI', 'whatsapp_enabled', '"true"'),
  ('TENANT_ID_AQUI', 'email_enabled', '"false"'),
  ('TENANT_ID_AQUI', 'sms_enabled', '"false"')
ON CONFLICT (tenant_id, key) DO NOTHING;


------------------------------------------------------------
-- BLOCO 2: Vincular seu usuário ao tenant
-- Execute DEPOIS de fazer signup no sistema com seu email
------------------------------------------------------------

-- 2.1 Descobrir o user_id do signup
-- Execute esta query para encontrar seu user_id:
SELECT id, email, created_at
FROM auth.users
WHERE email = 'marioneto982@hotmail.com'
ORDER BY created_at DESC
LIMIT 1;
-- ATENÇÃO: ANOTE O ID RETORNADO — é o user_id


-- 2.2 Vincular profile ao tenant
-- ATENÇÃO: SUBSTITUA 'USER_ID_AQUI' e 'TENANT_ID_AQUI'
UPDATE public.profiles
SET
  tenant_id = 'TENANT_ID_AQUI',   -- COLE O TENANT_ID
  full_name = 'Mario Dias Borges Neto',
  phone = '5564999955136',
  is_active = true,
  updated_at = now()
WHERE user_id = 'USER_ID_AQUI';    -- COLE O USER_ID


-- 2.3 Criar role de admin para o tenant
INSERT INTO public.user_roles (user_id, tenant_id, role)
VALUES (
  'USER_ID_AQUI',    -- COLE O USER_ID
  'TENANT_ID_AQUI',  -- COLE O TENANT_ID
  'tenant_admin'
)
ON CONFLICT (user_id, tenant_id, role) DO NOTHING;


------------------------------------------------------------
-- BLOCO 3: Inserir devedor de teste (VOCÊ)
-- Para teste end-to-end antes de importar a planilha real
------------------------------------------------------------

-- 3.1 Criar devedor de teste
INSERT INTO public.debtors (
  id, tenant_id, name, document_type, document_number,
  email, phone_primary, address_street, address_city,
  address_state, address_zip, contact_score, contact_preference
)
VALUES (
  gen_random_uuid(),
  'TENANT_ID_AQUI',     -- COLE O TENANT_ID
  'Mario Dias Borges Neto',
  'cpf',
  '05013897173',
  'marioneto982@hotmail.com',
  '5564999955136',
  'AV RIO GRANDE 847',
  'Iturama',
  'MG',
  '38280000',
  75,
  'whatsapp'
)
RETURNING id;
-- ATENÇÃO: ANOTE O DEBTOR_ID RETORNADO


-- 3.2 Criar dívida de teste (R$ 350,00 vencida há 90 dias)
INSERT INTO public.debts (
  tenant_id, debtor_id, portfolio_id,
  external_reference, creditor_name, creditor_document,
  original_amount, interest_amount, penalty_amount, total_amount,
  due_date, days_overdue, aging_bucket, status
)
VALUES (
  'TENANT_ID_AQUI',      -- COLE O TENANT_ID
  'DEBTOR_ID_AQUI',      -- COLE O DEBTOR_ID
  'PORTFOLIO_ID_AQUI',   -- COLE O PORTFOLIO_ID
  'TESTE-001',
  'A Econômica Supermercados',
  '49848394000121',
  350.00,
  22.50,
  35.00,
  407.50,
  (CURRENT_DATE - INTERVAL '90 days')::DATE,
  90,
  '61-90',
  'aberta'
)
RETURNING id;
-- ATENÇÃO: ANOTE O DEBT_ID RETORNADO


-- 3.3 Criar caso de cobrança para o devedor de teste
INSERT INTO public.collection_cases (
  tenant_id, debtor_id, portfolio_id,
  stage, assigned_type, priority,
  total_debt, debts_count, next_action, next_action_date
)
VALUES (
  'TENANT_ID_AQUI',     -- COLE O TENANT_ID
  'DEBTOR_ID_AQUI',     -- COLE O DEBTOR_ID
  'PORTFOLIO_ID_AQUI',  -- COLE O PORTFOLIO_ID
  'novo',
  'ai',
  'media',
  407.50,
  1,
  'Primeiro contato via WhatsApp',
  now()
)
RETURNING id, stage;


------------------------------------------------------------
-- BLOCO 4: Verificações finais
-- Execute para confirmar que tudo está correto
------------------------------------------------------------

-- 4.1 Verificar tenant criado
SELECT id, name, cnpj, status FROM public.tenants
WHERE cnpj = '49848394000121';

-- 4.2 Verificar carteira
SELECT id, name, status FROM public.portfolios
WHERE tenant_id = (SELECT id FROM public.tenants WHERE cnpj = '49848394000121');

-- 4.3 Verificar perfil vinculado
SELECT p.full_name, p.tenant_id, ur.role
FROM public.profiles p
LEFT JOIN public.user_roles ur ON ur.user_id = p.user_id AND ur.tenant_id = p.tenant_id
WHERE p.tenant_id = (SELECT id FROM public.tenants WHERE cnpj = '49848394000121');

-- 4.4 Verificar devedor de teste
SELECT d.name, d.document_number, d.phone_primary, dt.total_amount, cc.stage
FROM public.debtors d
JOIN public.debts dt ON dt.debtor_id = d.id
JOIN public.collection_cases cc ON cc.debtor_id = d.id
WHERE d.tenant_id = (SELECT id FROM public.tenants WHERE cnpj = '49848394000121');

-- 4.5 Verificar configurações do tenant
SELECT key, value FROM public.tenant_settings
WHERE tenant_id = (SELECT id FROM public.tenants WHERE cnpj = '49848394000121')
ORDER BY key;


------------------------------------------------------------
-- PRONTO! Se todas as verificações retornaram dados,
-- o sistema está configurado para A Econômica Iturama.
--
-- PRÓXIMOS PASSOS:
--   1. Faça login no sistema com marioneto982@hotmail.com
--   2. Acesse /settings/payments → configure Asaas sandbox
--   3. Acesse /settings/zapsign → configure ZapSign
--   4. Acesse /cases → seu caso de teste deve aparecer
--   5. Envie "oi" para o número da Júlia no WhatsApp
--      e teste o fluxo completo das 5 fases
------------------------------------------------------------
