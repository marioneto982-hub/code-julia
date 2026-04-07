-- Correção: grants na tabela debts para acesso via PostgREST/Data API
-- A tabela existia com grants apenas para service_role.
-- Sem grants para authenticated/anon, o PostgREST não expõe a tabela.

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.debts TO authenticated;
GRANT SELECT ON TABLE public.debts TO anon;
GRANT ALL ON TABLE public.debts TO authenticator;

-- Garantir que todas as tabelas do public schema tenham grants corretos
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Forçar reload do schema cache do PostgREST
NOTIFY pgrst, 'reload schema';
