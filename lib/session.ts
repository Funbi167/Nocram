import type { Session } from '@supabase/supabase-js';

/**
 * Tokens are also set as httpOnly cookies. They are returned in the body so a separately-hosted frontend (or mobile
 * client) can use `Authorization: Bearer <accessToken>` and Supabase Realtime. Treat them like passwords client-side.
 */
export function sessionDto(s: Session | null) {
  return s ? { tokenType: 'bearer' as const, accessToken: s.access_token, refreshToken: s.refresh_token, expiresAt: s.expires_at ?? null } : null;
}
