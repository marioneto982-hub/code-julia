-- ============================================================
-- BUG-INF-01: Configurar ENCRYPTION_KEY no PostgreSQL
-- Pré-requisito: secret ENCRYPTION_KEY adicionado no Supabase Dashboard
-- ============================================================

-- Habilitar extensão de criptografia (se não existir)
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- IMPORTANTE: Após adicionar o secret ENCRYPTION_KEY no Dashboard do Supabase,
-- execute manualmente no SQL Editor:
--
--   ALTER DATABASE postgres SET app.encryption_key TO 'Za68yPjZ35pSWhQv0aWmUZ6Wwr7p0GRL/TFPRIaXcD4=';
--
-- Verificação:
--   SELECT pgp_sym_decrypt(
--     pgp_sym_encrypt('ok', current_setting('app.encryption_key')),
--     current_setting('app.encryption_key')
--   );
--   -- Deve retornar: 'ok'

-- Função helper para descriptografar de forma segura
CREATE OR REPLACE FUNCTION decrypt_api_key_safe(encrypted_value TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  decrypted TEXT;
  enc_key TEXT;
BEGIN
  BEGIN
    enc_key := current_setting('app.encryption_key');
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'ENCRYPTION_KEY não configurada. Execute: ALTER DATABASE postgres SET app.encryption_key TO ''valor'';';
  END;

  BEGIN
    decrypted := pgp_sym_decrypt(encrypted_value::bytea, enc_key);
    RETURN decrypted;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'Falha ao descriptografar. Verifique se a chave está correta.';
  END;
END;
$$;
