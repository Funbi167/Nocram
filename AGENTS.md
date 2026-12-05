# Agent / contributor notes

- Do not edit `index.html`, `landing.css`, `script.js`, `tailwind-config.js` unless the task is the frontend. They are the source of truth for the landing page; `public/` copies are generated.
- Routes live in `app/api/**/route.ts`, are wrapped with `route()` from `lib/http.ts`, derive the user with `requireUser(req)`, validate with Zod (`lib/validation.ts`), and delegate to `lib/services/*`.
- Success envelope `{ data }`; error envelope `{ error: { code, message, details? } }`. Throw `AppError`/`Errors.*`, never return ad-hoc errors.
- Every new table needs a migration with RLS enabled. Never edit applied migrations; add a new one.
- Never log request bodies, tokens or prompts. Never expose provider errors to clients.
- Checks: `npm run typecheck && npm test`.
