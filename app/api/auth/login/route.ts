import { AppError } from '@/lib/errors';
import { ensureProfile } from '@/lib/auth';
import { authUnavailable, isAuthOutage } from '@/lib/authErrors';
import { ok, readJson, route } from '@/lib/http';
import { sessionDto } from '@/lib/session';
import { getMe } from '@/lib/services/onboarding';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { loginSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = route(async (req) => {
  const input = await readJson(req, loginSchema);
  const supabase = createSupabaseServerClient();

  const { data, error } = await supabase.auth.signInWithPassword({ email: input.email, password: input.password });

  if (error && isAuthOutage(error)) throw authUnavailable();
  if (error || !data.user || !data.session) {
    if (error?.code === 'email_not_confirmed') throw new AppError(403, 'EMAIL_NOT_CONFIRMED', 'Please confirm your email address first.');
    if (error?.status === 429 || error?.code === 'over_request_rate_limit') {
      throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait a few minutes and try again.');
    }
    // One generic message for unknown email / wrong password.
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }

  const profile = await ensureProfile(data.user);
  return ok({ user: await getMe(profile), session: sessionDto(data.session) });
});
