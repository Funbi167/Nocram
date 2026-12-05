import { AppError } from '@/lib/errors';
import { env } from '@/lib/env';
import { ensureProfile } from '@/lib/auth';
import { authUnavailable, isAuthOutage } from '@/lib/authErrors';
import { readJson, route } from '@/lib/http';
import { sessionDto } from '@/lib/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { signupSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = route(async (req) => {
  const input = await readJson(req, signupSchema);
  const supabase = createSupabaseServerClient();

  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: { data: { full_name: input.fullName }, emailRedirectTo: `${env().APP_URL}/` },
  });

  if (error && isAuthOutage(error)) throw authUnavailable();
  if (error) {
    if (error.code === 'user_already_exists') throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
    if (error.code === 'weak_password') throw new AppError(400, 'WEAK_PASSWORD', 'Choose a stronger password.');
    if (error.status === 429 || error.code === 'over_request_rate_limit' || error.code === 'over_email_send_rate_limit') {
      throw new AppError(429, 'RATE_LIMITED', 'Too many attempts. Please wait a few minutes and try again.');
    }
    throw new AppError(400, 'SIGNUP_FAILED', 'Could not create the account. Check your details and try again.');
  }
  if (!data.user) throw new AppError(502, 'SIGNUP_FAILED', 'Could not create the account. Please try again.');

  // With email confirmation ON, an already-registered email returns an obfuscated user with no identities:
  // respond identically (no account enumeration) and do not create a profile for someone else's identity.
  const obfuscated = (data.user.identities?.length ?? 1) === 0;
  if (!obfuscated) await ensureProfile(data.user);

  return Response.json(
    {
      data: {
        user: { email: input.email, fullName: input.fullName },
        emailConfirmationRequired: !data.session,
        session: sessionDto(data.session),
      },
    },
    { status: 201 },
  );
});
