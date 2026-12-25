import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedServerClient: SupabaseClient | null | undefined;

const globalForSupabase = globalThis as typeof globalThis & {
  __hardrSupabaseBrowserClient?: SupabaseClient | null;
};

function readPublicEnv(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  return { url, key };
}

export function getSupabaseClient(): SupabaseClient | null {
  if (typeof window !== 'undefined') {
    return getSupabaseBrowserAuthClient();
  }

  if (cachedServerClient !== undefined) {
    return cachedServerClient;
  }

  const env = readPublicEnv();
  if (!env) {
    cachedServerClient = null;
    return null;
  }

  cachedServerClient = createClient(env.url, env.key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return cachedServerClient;
}

export function getSupabaseBrowserAuthClient(): SupabaseClient | null {
  if (typeof window === 'undefined') {
    return getSupabaseClient();
  }
  if (globalForSupabase.__hardrSupabaseBrowserClient !== undefined) {
    return globalForSupabase.__hardrSupabaseBrowserClient;
  }

  const env = readPublicEnv();
  if (!env) {
    globalForSupabase.__hardrSupabaseBrowserClient = null;
    return null;
  }

  globalForSupabase.__hardrSupabaseBrowserClient = createClient(env.url, env.key, {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return globalForSupabase.__hardrSupabaseBrowserClient;
}
