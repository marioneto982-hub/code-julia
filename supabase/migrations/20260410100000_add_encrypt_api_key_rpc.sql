-- Correção 1: criar RPC encrypt_api_key_with_key (par da decrypt existente)
-- A decrypt já existe em 20260328171745. Esta migration adiciona a encrypt.

CREATE OR REPLACE FUNCTION public.encrypt_api_key_with_key(plain_key text, encryption_key text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
  SELECT extensions.pgp_sym_encrypt(plain_key, encryption_key)::text
$$;

-- Garantir que ambas as funções tenham grants corretos
GRANT EXECUTE ON FUNCTION public.encrypt_api_key_with_key(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.encrypt_api_key_with_key(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decrypt_api_key_with_key(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.decrypt_api_key_with_key(text, text) TO authenticated;
