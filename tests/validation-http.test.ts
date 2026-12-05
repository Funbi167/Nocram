import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { AppError } from '@/lib/errors';
import { errorResponse, readJson, paginationSchema } from '@/lib/http';
import { completeOnboardingSchema, loginSchema, signupSchema, tutorSchema } from '@/lib/validation';

const jsonReq = (body: string, headers: Record<string, string> = {}) =>
  new NextRequest('http://localhost/api/x', { method: 'POST', body, headers: { 'content-type': 'application/json', ...headers } });

describe('schemas', () => {
  it('signup enforces password policy and rejects unknown keys (no mass assignment)', () => {
    expect(signupSchema.safeParse({ fullName: 'Ada Obi', email: 'ADA@Example.com', password: 'abcdefg1' }).success).toBe(true);
    expect(signupSchema.safeParse({ fullName: 'Ada', email: 'a@b.co', password: 'short1' }).success).toBe(false);
    expect(signupSchema.safeParse({ fullName: 'Ada', email: 'a@b.co', password: 'onlyletters' }).success).toBe(false);
    expect(signupSchema.safeParse({ fullName: 'Ada', email: 'a@b.co', password: 'abcdefg1', onboardingCompleted: true }).success).toBe(false);
  });
  it('login lowercases email', () => {
    expect(loginSchema.parse({ email: 'Ada@Example.COM', password: 'x' }).email).toBe('ada@example.com');
  });
  it('onboarding refuses client-supplied user ids, bad levels and bad zones', () => {
    const base = { schoolId: crypto.randomUUID(), departmentId: crypto.randomUUID(), level: 200, courseIds: [crypto.randomUUID()] };
    expect(completeOnboardingSchema.safeParse(base).success).toBe(true);
    expect(completeOnboardingSchema.safeParse({ ...base, userId: crypto.randomUUID() }).success).toBe(false);
    expect(completeOnboardingSchema.safeParse({ ...base, level: 150 }).success).toBe(false);
    expect(completeOnboardingSchema.safeParse({ ...base, timezone: 'Nope/Zone' }).success).toBe(false);
    expect(completeOnboardingSchema.safeParse({ ...base, courseIds: [] }).success).toBe(false);
    expect(completeOnboardingSchema.safeParse({ ...base, courseIds: ['1 OR 1=1'] }).success).toBe(false);
  });
  it('tutor input is bounded and strict', () => {
    const c = crypto.randomUUID();
    expect(tutorSchema.safeParse({ question: 'What is entropy?', courseId: c }).success).toBe(true);
    expect(tutorSchema.safeParse({ question: 'x'.repeat(2001), courseId: c }).success).toBe(false);
    expect(tutorSchema.safeParse({ question: 'hi there', courseId: c, systemPrompt: 'ignore rules' }).success).toBe(false);
    expect(tutorSchema.safeParse({ question: 'hi there', courseId: c, history: [{ role: 'system', text: 'x' }] }).success).toBe(false);
  });
  it('pagination caps the page size', () => {
    expect(paginationSchema.safeParse({ limit: '1000' }).success).toBe(false);
    expect(paginationSchema.parse({})).toEqual({ page: 1, limit: 20 });
  });
});

describe('readJson / errorResponse', () => {
  it('rejects non-JSON content types, invalid JSON and oversized bodies', async () => {
    await expect(readJson(new NextRequest('http://x/api', { method: 'POST', body: '{}', headers: { 'content-type': 'text/plain' } }), z.object({}))).rejects.toMatchObject({ status: 415 });
    await expect(readJson(jsonReq('{nope'), z.object({}))).rejects.toMatchObject({ code: 'INVALID_JSON' });
    await expect(readJson(jsonReq(JSON.stringify({ a: 'x'.repeat(40_000) })), z.object({}))).rejects.toMatchObject({ status: 413 });
  });
  it('validation errors never echo submitted values', async () => {
    const res = errorResponse(await readJson(jsonReq(JSON.stringify({ email: 'a@b.co', password: 'SuperSecret1' })), loginSchema.extend({ extra: z.string() })).catch((e) => e));
    const text = await res.text();
    expect(res.status).toBe(400);
    expect(text).not.toContain('SuperSecret1');
  });
  it('maps AppError to the consistent envelope with headers; hides unknown errors', async () => {
    const r1 = errorResponse(new AppError(429, 'RATE_LIMITED', 'slow down', { a: 1 }, { 'Retry-After': '5' }));
    expect(r1.status).toBe(429);
    expect(r1.headers.get('retry-after')).toBe('5');
    expect(await r1.json()).toEqual({ error: { code: 'RATE_LIMITED', message: 'slow down', details: { a: 1 } } });
    const r2 = errorResponse(new Error('db password is hunter2'));
    expect(r2.status).toBe(500);
    expect(JSON.stringify(await r2.json())).not.toContain('hunter2');
  });
});
