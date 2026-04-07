# Runbook Operacional — ENCRYPTION_KEY

## Objetivo

Configurar e validar a `ENCRYPTION_KEY` necessária para descriptografar credenciais de tenants (Asaas API Key, ZapSign Token) armazenadas com `pgp_sym_encrypt`.

> **⚠️ NUNCA commitar o valor literal da ENCRYPTION_KEY em migrations ou código versionado.**

---

## 1. Configurar o Secret ENCRYPTION_KEY

No painel do projeto Lovable Cloud, adicionar o secret:

- **Nome:** `ENCRYPTION_KEY`
- **Valor:** Uma chave forte (mínimo 32 caracteres). Exemplo de geração:
  ```bash
  openssl rand -base64 32
  ```

Todas as Edge Functions que usam `safeDecrypt` (de `_shared/crypto.ts`) leem este secret via `Deno.env.get("ENCRYPTION_KEY")`.

---

## 2. Verificar Leitura do Secret em Edge Function

Criar/usar uma Edge Function de teste temporária:

```typescript
// Teste — não expor em produção
const key = Deno.env.get("ENCRYPTION_KEY");
console.log("ENCRYPTION_KEY configured:", !!key);
console.log("ENCRYPTION_KEY length:", key?.length || 0);
// NUNCA logar o valor da chave
```

---

## 3. Verificar/Ativar pgcrypto

Executar no SQL Editor do Lovable Cloud:

```sql
SELECT * FROM pg_extension WHERE extname = 'pgcrypto';
```

Se não retornar resultado:

```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
```

---

## 4. Configurar app.encryption_key (se aplicável)

O projeto usa a RPC `decrypt_api_key_with_key` que recebe a chave como parâmetro (não depende de `app.encryption_key`). 

**Se** o projeto tiver RPCs legadas que usam `current_setting('app.encryption_key')`:

```sql
-- TEMPLATE — substituir <SUA_CHAVE> pelo valor real manualmente
-- NUNCA commitar este SQL com o valor real
ALTER DATABASE postgres SET app.encryption_key = '<SUA_CHAVE>';
```

⚠️ Execute este SQL **manualmente** no SQL Editor. Não inclua em migrations.

---

## 5. Testar Encrypt/Decrypt

```sql
-- Teste sem credenciais reais
SELECT pgp_sym_decrypt(
  pgp_sym_encrypt('teste_valor_123', 'minha_chave_teste'),
  'minha_chave_teste'
) AS resultado;
-- Deve retornar: teste_valor_123
```

---

## 6. Verificar Colunas Criptografadas

```sql
-- Asaas
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'tenant_payment_config' 
AND column_name = 'api_key_encrypted';

-- ZapSign
SELECT column_name, data_type 
FROM information_schema.columns 
WHERE table_name = 'tenant_zapsign_config' 
AND column_name = 'token_encrypted';
```

---

## 7. Funções que Precisam de Redeploy

Após configurar `ENCRYPTION_KEY`, as seguintes Edge Functions precisam ser reimplantadas (automático no Lovable Cloud):

| Função | Usa Crypto |
|--------|-----------|
| `generate-payment` | ✅ `safeDecrypt` para Asaas API Key |
| `send-to-zapsign` | ✅ `safeDecrypt` para ZapSign Token |
| `payment-webhook` | ⚠️ Pode usar decrypt dependendo do fluxo |

---

## Grade de Validação — PASSOU/FALHOU

| # | Teste | Status |
|---|-------|--------|
| 1 | Secret `ENCRYPTION_KEY` salvo no projeto | ⬜ |
| 2 | `pgcrypto` habilitado no banco | ⬜ |
| 3 | `app.encryption_key` configurado (se aplicável) | ⬜ |
| 4 | `pgp_sym_encrypt/decrypt` funciona no SQL Editor | ⬜ |
| 5 | `generate-payment` sem erro de `encryption_key_not_configured` | ⬜ |
| 6 | Colunas `api_key_encrypted` e `token_encrypted` existem | ⬜ |

---

## Comportamento Fail-Closed

A implementação atual em `_shared/crypto.ts` garante:

- **Chave ausente →** `EncryptionKeyNotConfiguredError` → HTTP 503
- **Decrypt falhou →** `DecryptionFailedError` → HTTP 500
- **Nunca** chama API externa sem credencial válida
- **Nunca** loga valor descriptografado ou a chave em si
