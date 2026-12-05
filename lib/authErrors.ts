import type { AuthError } from '@supabase/supabase-js';
import { AppError } from './errors';

/** True when the failure is Supabase Auth being unreachable/erroring, as opposed to the user's credentials/input being wrong. */
export function isAuthOutage(error: AuthError): boolean {
  return error.name === 'AuthRetryableFetchError' || error.status === undefined || error.status === 0 || error.status >= 500;
}

export const authUnavailable = () =>
  new AppError(503, 'AUTH_UNAVAILABLE', 'Sign-in is temporarily unavailable. Please try again shortly.', undefined, { 'Retry-After': '30' });
