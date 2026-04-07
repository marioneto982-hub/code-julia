-- Hardening do fluxo de acordo: campos faltantes no devedor + termos canônicos.
-- Reversível: ver comentários inline.

-- 1. Campos de endereço faltantes no debtors (generate-agreement referencia mas não existem)
ALTER TABLE public.debtors
  ADD COLUMN IF NOT EXISTS address_number TEXT,
  ADD COLUMN IF NOT EXISTS address_district TEXT,
  ADD COLUMN IF NOT EXISTS email_secondary TEXT;

COMMENT ON COLUMN public.debtors.email_secondary IS
  'Email alternativo informado durante negociação — não sobrescreve o principal.';

-- 2. Campos canônicos do acordo na conversation_sessions (fonte de verdade dos termos negociados)
ALTER TABLE public.conversation_sessions
  ADD COLUMN IF NOT EXISTS email_confirmed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS agreement_total_amount NUMERIC,
  ADD COLUMN IF NOT EXISTS entry_amount NUMERIC DEFAULT 0,
  ADD COLUMN IF NOT EXISTS installment_count INTEGER,
  ADD COLUMN IF NOT EXISTS installment_amount NUMERIC,
  ADD COLUMN IF NOT EXISTS agreement_summary_text TEXT;

COMMENT ON COLUMN public.conversation_sessions.agreement_total_amount IS
  'Valor total do acordo confirmado na conversa. Fonte canônica para generate-agreement.';
COMMENT ON COLUMN public.conversation_sessions.agreement_summary_text IS
  'Resumo textual do acordo extraído da conversa (ex: "entrada R$150 + 12x R$87,50").';
