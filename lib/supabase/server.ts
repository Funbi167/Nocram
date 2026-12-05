import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { env } from '../env';

/** Cookie-session client for route handlers. Tokens are stored in httpOnly cookies. */
export function createSupabaseServerClient() {
  const e = env();
  const cookieStore = cookies();
  const isProd = process.env.NODE_ENV === 'production';
  const sameSite = e.AUTH_COOKIE_SAMESITE;
  return createServerClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookieOptions: {
      httpOnly: true,
      sameSite,
      secure: isProd || sameSite === 'none', // SameSite=None requires Secure
      path: '/',
    },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a context where cookies are read-only; session refresh will happen on the next write-capable request.
        }
      },
    },
  });
}

/** Stateless client for validating a Bearer access token (no cookies, no session persistence). */
export function createSupabaseAnonClient(): SupabaseClient {
  const e = env();
  return createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Service-role client. Server only; used for privileged Auth admin calls (e.g. revoking a Bearer session). */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const e = env();
  if (!e.SUPABASE_SERVICE_ROLE_KEY) return null;
  return createClient(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
