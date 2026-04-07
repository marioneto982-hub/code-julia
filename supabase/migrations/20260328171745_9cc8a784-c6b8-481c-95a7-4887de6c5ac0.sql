CREATE OR REPLACE FUNCTION public.decrypt_api_key_with_key(encrypted_key text, decryption_key text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $$
  SELECT extensions.pgp_sym_decrypt(encrypted_key::bytea, decryption_key)
$$;