# RecuperaCRM — Regras Permanentes

## PROJETO SUPABASE
- Project ID: fpbpsemgbynkwzbcpixa
- URL: https://fpbpsemgbynkwzbcpixa.supabase.co
- Publishable Key: sb_publishable_YePzltV6CJ3AW-92oZzSVA_Dakyaoj0

## REGRA ABSOLUTA
- NUNCA usar yyvrqcrodshgsumzkakc — esse projeto NÃO existe mais
- NUNCA usar recuperacrm.lovable.app — domínio antigo abandonado
- SEMPRE usar fpbpsemgbynkwzbcpixa em todos os comandos supabase
- SEMPRE usar --project-ref fpbpsemgbynkwzbcpixa

## PROJETO
- Frontend: https://www.recuperacrm.com.br (Vercel)
- Repo: marioneto982-hub/recuperacrm (branch main)
- Pasta local: C:\Users\USER\recuperacrm

## STACK
- Frontend: React 18 + TypeScript + Vite + Tailwind + Shadcn/UI
- Backend: Supabase (fpbpsemgbynkwzbcpixa) — PostgreSQL + Edge Functions Deno
- IA conversa: Google Gemini (via Lovable AI Gateway) — NÃO é Codex
- IA documentos: Anthropic Codex Codex-sonnet-4-20250514
- WhatsApp: Z-API
- Webhook Z-API: https://fpbpsemgbynkwzbcpixa.supabase.co/functions/v1/ai-agent

## EDGE FUNCTIONS ATIVAS
- ai-agent (--no-verify-jwt)
- send-whatsapp (--no-verify-jwt)
- health-check
- api-import-cases (--no-verify-jwt) — importação wizard / parcelas / API keys
- overdue-handler (--no-verify-jwt) — juros em dívidas vencidas (RPC update_debts_overdue)

## SECRETS CONFIGURADOS
ANTHROPIC_API_KEY, ENCRYPTION_KEY, OPENAI_API_KEY,
ZAPI_INSTANCE_ID, ZAPI_TOKEN, ZAPI_CLIENT_TOKEN, ZAPI_WEBHOOK_SECRET,
ZAPSIGN_API_TOKEN, ZAPSIGN_WEBHOOK_TOKEN,
SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY

## DEVEDOR DE TESTE
- Nome: Mario Dias Borges Neto
- CPF: 05013897173
- Telefone: +5564999955136
- Endereço: AV RIO GRANDE, 847, Iturama — CEP 38280000

## FECHO DE TAREFA (main + GitHub + Supabase)
Após alterações em `src/`, `supabase/` ou workflows: **commit + push `main`**; **deploy** das edge functions tocadas (`fpbpsemgbynkwzbcpixa`); confirmar com:

  npm run verify:sync

Exige `HEAD` = `origin/main` (após `git fetch`) e lista versão/`updated_at` das funções monitorizadas. Variável opcional: `VERIFY_SYNC_FUNCTIONS=ai-agent,send-whatsapp`.

Regra Cursor: `.cursor/rules/sync-main-github-supabase.mdc` (sempre ativa).

## COMANDOS PADRÃO
Deploy função:
  npx supabase functions deploy [nome] --project-ref fpbpsemgbynkwzbcpixa --no-verify-jwt

Ver secrets:
  npx supabase secrets list --project-ref fpbpsemgbynkwzbcpixa

Ver funções:
  npx supabase functions list --project-ref fpbpsemgbynkwzbcpixa

Set secret:
  npx supabase secrets set NOME=valor --project-ref fpbpsemgbynkwzbcpixa
