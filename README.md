# NoCram

AI-powered daily learning for Nigerian university students: syllabus-matched lessons, an AI tutor, streaks and study groups.

This repo contains:

- **Static landing page** (`index.html`, `landing.css`, `script.js`, `tailwind-config.js`) - unchanged. `npm run sync:static` copies it into `public/` (git-ignored) so one Vercel deployment serves it at `/`.
- **Backend** - Next.js 14 App Router route handlers (`app/api/**`), services (`lib/**`), Prisma schema + SQL migrations (`prisma/**`). API reference: [`docs/API.md`](docs/API.md).

Stack: Next.js 14 + TypeScript, Prisma, Supabase (Postgres, Auth, Realtime), Claude API, Resend, Sentry, Zod.

## Local setup

```bash
npm install                      # also runs `prisma generate`
cp .env.example .env             # fill in real values (never commit .env)
npm run db:migrate:deploy        # applies prisma/migrations to DIRECT_URL
npm run db:seed                  # OPTIONAL sample schools/courses (upsert-only)
npm run dev                      # http://localhost:3000  (API at /api/*)
npm run typecheck && npm test
```

Static site on its own origin (as `.vscode/launch.json` does, port 8080)? Put that origin in `ALLOWED_ORIGINS`.

## Environment variables

See `.env.example` (placeholders only). Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `DATABASE_URL`, `DIRECT_URL`, `APP_URL`.
Feature-gated: `ANTHROPIC_API_KEY` + `ANTHROPIC_MODEL` (lessons/tutor; endpoints return 503 `AI_NOT_CONFIGURED` without them), `RESEND_API_KEY` + `EMAIL_FROM` (welcome email), `SENTRY_DSN`, `SUPABASE_SERVICE_ROLE_KEY` (revoking Bearer sessions on logout only).
Tunables: `TUTOR_DAILY_LIMIT` (20), `LESSON_GEN_DAILY_LIMIT` (15), `AI_TIMEOUT_MS`, `AI_*_MAX_TOKENS`, `ANTHROPIC_TUTOR_MODEL`, `AUTH_COOKIE_SAMESITE`.

## Supabase setup

1. **Project** - create one; copy URL + anon key (+ service-role key, server only).
2. **Database URLs** - `DATABASE_URL` = pooled (port 6543, `?pgbouncer=true`), `DIRECT_URL` = direct (5432).
3. **Migrations** - `npm run db:migrate:deploy` applies:
   - `0001_init` - tables, FKs, unique constraints, indexes, CHECK constraints.
   - `0002_rls_realtime` - enables RLS on **every** table (deny-all), adds member-only `SELECT` policies for chat, FK `users.id -> auth.users.id`, adds `group_messages` to the `supabase_realtime` publication, revokes default anon/authenticated grants. Statements touching Supabase-only objects are guarded, so it also runs on plain Postgres.
   - Future migrations that add tables **must** `ENABLE ROW LEVEL SECURITY` too.
4. **Auth** (Authentication -> Providers -> Email): enable email/password. Recommended: enable "Confirm email". Add your site URL and `APP_URL` to *URL Configuration -> Redirect URLs*.
5. **Email via Resend**: Project Settings -> Auth -> SMTP: host `smtp.resend.com`, port `465`, user `resend`, password = Resend API key, sender on a domain verified in Resend. (Supabase sends confirmation/reset mails; the app itself sends the welcome mail via the Resend SDK.)
6. **Realtime**: nothing else to enable - migration 0002 publishes `group_messages`. Confirm under Database -> Publications.

### Realtime chat flow

- **Send**: `POST /api/groups/:id/messages` (server verifies membership, cleans text, applies burst limit, inserts).
- **Receive**: client subscribes with the user's access token (see `lib/supabase/browser.ts`). Postgres Changes evaluates RLS per subscriber, so non-members never receive rows. Clients cannot insert directly: no INSERT policy exists and table grants are revoked.
- **History**: `GET /api/groups/:id/messages`.
- Render message `content` as **text**, never HTML.

## Deploying to Vercel

1. Import the repo (framework: Next.js). Build command is `npm run build` (runs `prisma generate` and `sync:static`).
2. Add all env vars (Production + Preview). Set `APP_URL` to the deployed origin.
3. Run migrations against production from CI or your machine: `DIRECT_URL=... npx prisma migrate deploy` (do not run `migrate dev` or `db seed` against production).
4. Sentry: set `SENTRY_*`; source maps upload when `SENTRY_AUTH_TOKEN` is present.
5. AI routes set `maxDuration = 60`; this needs a Vercel plan that allows it. Hobby caps lower - lower `AI_TIMEOUT_MS` accordingly.
6. Cookies are `httpOnly`, `Secure` in production. If the frontend is on a different *site* than the API, set `AUTH_COOKIE_SAMESITE=none`, list the origin in `ALLOWED_ORIGINS`, or use Bearer tokens.

## Security model (summary)

- Identity always comes from the verified Supabase session (`lib/auth.ts`); user ids in bodies/queries are never trusted (strict Zod schemas reject them).
- Ownership is enforced in queries (`enrollments.some({ userId })`); foreign or missing resources return 404 (no IDOR/existence leak).
- Tutor/lesson AI: server-built system prompt, enrollment-scoped context, untrusted input delimited and stripped of prompt tags; provider errors mapped to safe messages (Sentry only).
- Daily quota is reserved atomically (Postgres advisory lock + count + insert in one transaction); failed provider calls are refunded. Verified: 40 concurrent attempts against a limit of 20 yield exactly 20 (27 without the lock).
- Output hygiene: AI text stripped of HTML/dangerous link schemes; chat stored as plain text.
- Middleware: CORS allow-list, Origin-based CSRF check for cookie-authenticated writes, security headers, `no-store`.
- Prisma uses parameterised queries; the only raw SQL binds its argument.
- Sentry drops request bodies/cookies/auth headers; passwords/tokens/prompts are never logged. `AIAccessLog` stores token counts only.

## Known limits

See "Status and limitations" in `docs/API.md`.
