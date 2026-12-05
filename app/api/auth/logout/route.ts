import { bearerToken } from '@/lib/auth';
import { ok, route } from '@/lib/http';
import { createSupabaseAdminClient, createSupabaseServerClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Idempotent: always succeeds. Cookie sessions are cleared; Bearer sessions are revoked when the service key is configured. */
export const POST = route(async (req) => {
  const token = bearerToken(req);
  if (token) {
    const admin = createSupabaseAdminClient();
    if (admin) await admin.auth.admin.signOut(token).catch(() => undefined);
  } else {
    await createSupabaseServerClient().auth.signOut().catch(() => undefined);
  }
  return ok({ loggedOut: true });
});
