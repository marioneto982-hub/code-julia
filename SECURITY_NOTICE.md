# Security Notice — RecuperaCRM

## BUG-SEC-01: Service Role JWT exposto em migrations

### Status: PENDENTE DE ROTAÇÃO

### Descrição
O JWT de `service_role` foi incluído em texto claro nas seguintes migrations:
- `supabase/migrations/20260406000000_message_queue_delay.sql`
- A versão anterior de `20260413000000_fix_cron_jwt_vault.sql` (no histórico Git)

Mesmo após a correção da migration, o JWT permanece no histórico Git.

### Ação Necessária

**1. Inserir o JWT no Vault (antes de rodar a migration)**

No SQL Editor do Supabase Dashboard, execute:
```sql
INSERT INTO vault.secrets (name, secret, description)
VALUES (
  'service_role_key',
  '<COLE_O_SERVICE_ROLE_JWT_AQUI>',
  'Supabase service role JWT for cron edge function calls'
);
```

O JWT pode ser encontrado em: Dashboard > Settings > API > service_role key.

**2. Aplicar a migration `20260413000000`**
```bash
npx supabase db push --linked
```

**3. Rotacionar o JWT (OBRIGATÓRIO)**

Após aplicar a migration com sucesso:
1. Acesse: https://supabase.com/dashboard/project/fpbpsemgbynkwzbcpixa/settings/api
2. Clique em "Regenerate" no service_role key
3. Copie o novo JWT
4. Atualize no Vault:
   ```sql
   UPDATE vault.secrets SET secret = '<NOVO_JWT>' WHERE name = 'service_role_key';
   ```
5. Atualize o secret nas Edge Functions:
   ```bash
   npx supabase secrets set SUPABASE_SERVICE_ROLE_KEY="<NOVO_JWT>" --project-ref fpbpsemgbynkwzbcpixa
   ```

**4. Verificar que nenhum cron ainda usa JWT inline**
```sql
SELECT jobname FROM cron.job WHERE command LIKE '%eyJhbG%';
```
O resultado deve ser vazio (0 rows).

### Prevenção
- Nunca commitar JWTs, API keys ou secrets em arquivos de migration
- Usar `vault.secrets` + `cron_edge_headers()` para autenticação de cron jobs
- Segredos devem ser configurados via Dashboard ou `supabase secrets set`
