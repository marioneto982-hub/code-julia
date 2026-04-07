/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_ENABLE_REALTIME?: string;
  readonly VITE_SENTRY_DSN?: string;
}
