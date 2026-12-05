import type { User as AuthUser } from '@supabase/supabase-js';
import type { User } from '@prisma/client';
import type { NextRequest } from 'next/server';
import { prisma } from './db';
import { Errors } from './errors';
import { createSupabaseAnonClient, createSupabaseServerClient } from './supabase/server';

export function bearerToken(req: NextRequest): string | null {
  const h = req.headers.get('authorization');
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m?.[1] ?? null;
}

/** Validates the session with Supabase Auth (getUser hits the Auth server; it does not trust an unverified cookie). */
export async function getAuthUser(req: NextRequest): Promise<AuthUser | null> {
  const token = bearerToken(req);
  if (token) {
    const { data, error } = await createSupabaseAnonClient().auth.getUser(token);
    return error ? null : data.user;
  }
  const { data, error } = await createSupabaseServerClient().auth.getUser();
  return error ? null : data.user;
}

export function displayNameFor(u: AuthUser): string {
  const meta = u.user_metadata as Record<string, unknown> | undefined;
  const name = typeof meta?.full_name === 'string' ? meta.full_name.trim() : '';
  return (name || (u.email?.split('@')[0] ?? 'Student')).slice(0, 100);
}

/** Creates the app profile row for an authenticated identity if it does not exist yet (idempotent). */
export async function ensureProfile(authUser: AuthUser): Promise<User> {
  if (!authUser.email) throw Errors.unauthorized('Account has no email address.');
  return prisma.user.upsert({
    where: { id: authUser.id },
    update: {},
    create: { id: authUser.id, email: authUser.email.toLowerCase(), fullName: displayNameFor(authUser) },
  });
}

/**
 * The ONLY way route handlers learn who the caller is. User ids are always derived from the verified session,
 * never from request bodies, query strings or path params.
 */
export async function requireUser(req: NextRequest): Promise<User> {
  const authUser = await getAuthUser(req);
  if (!authUser) throw Errors.unauthorized();
  const profile = await prisma.user.findUnique({ where: { id: authUser.id } });
  return profile ?? ensureProfile(authUser);
}
