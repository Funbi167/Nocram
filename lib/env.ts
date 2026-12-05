import { z } from 'zod';

const emptyToUndefined = (v: unknown) => (v === '' ? undefined : v);
const optStr = z.preprocess(emptyToUndefined, z.string().min(1).optional());
const intWithDefault = (def: number, min: number, max: number) =>
  z.preprocess(emptyToUndefined, z.coerce.number().int().min(min).max(max).default(def));

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: optStr,
  APP_URL: z.preprocess(emptyToUndefined, z.string().url().default('http://localhost:3000')),
  ALLOWED_ORIGINS: z.preprocess(emptyToUndefined, z.string().default('')),
  AUTH_COOKIE_SAMESITE: z.preprocess(emptyToUndefined, z.enum(['lax', 'none', 'strict']).default('lax')),
  ANTHROPIC_API_KEY: optStr,
  ANTHROPIC_MODEL: optStr,
  ANTHROPIC_TUTOR_MODEL: optStr,
  AI_TIMEOUT_MS: intWithDefault(45_000, 1_000, 120_000),
  AI_LESSON_MAX_TOKENS: intWithDefault(3_500, 500, 16_000),
  AI_TUTOR_MAX_TOKENS: intWithDefault(900, 100, 4_000),
  TUTOR_DAILY_LIMIT: intWithDefault(20, 1, 10_000),
  LESSON_GEN_DAILY_LIMIT: intWithDefault(15, 1, 10_000),
  RESEND_API_KEY: optStr,
  EMAIL_FROM: optStr,
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

/** Lazily validated so `next build` does not require runtime secrets. Throws a generic error (never echoes values). */
export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const keys = parsed.error.issues.map((i) => i.path.join('.')).join(', ');
      throw new Error(`Invalid or missing environment variables: ${keys}`);
    }
    cached = parsed.data;
  }
  return cached;
}

/** Origins allowed to call the API with credentials (CORS) and to send state-changing requests (CSRF). */
export function allowedOrigins(): string[] {
  const e = env();
  const extra = e.ALLOWED_ORIGINS.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
  return Array.from(new Set([e.APP_URL.replace(/\/$/, ''), ...extra]));
}
