import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./types";
import {
  createDisabledRealtimeChannelStub,
  isSupabaseRealtimeEnabled,
  logSupabaseRealtimeConfigOnce,
} from "@/lib/supabase-realtime";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

logSupabaseRealtimeConfigOnce();

const baseClient = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
  },
});

if (!isSupabaseRealtimeEnabled()) {
  (baseClient as SupabaseClient<Database>).channel = () => createDisabledRealtimeChannelStub();
}

export const supabase = baseClient;
export { isSupabaseRealtimeEnabled } from "@/lib/supabase-realtime";
