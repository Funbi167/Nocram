# NoCram API

Base path `/api`. JSON only (`Content-Type: application/json` on bodies). Auth: httpOnly session cookie **or** `Authorization: Bearer <accessToken>`.

Success: `{ "data": ... }`. Error: `{ "error": { "code": "...", "message": "...", "details"?: ... } }`.
Lists return `{ items, pagination: { page, limit, total, totalPages } }` (`?page=1&limit=20`, limit max 100).

Common errors: 400 `VALIDATION_ERROR` (details: `[{path,message}]`), 401 `UNAUTHORIZED`, 403 `FORBIDDEN|CSRF_ORIGIN_MISMATCH|NOT_A_MEMBER`, 404 `NOT_FOUND`, 413, 415, 429 `RATE_LIMITED`, 500 `INTERNAL_ERROR`, 502/503/504 `AI_*`.

## Auth
| Method | Path | Notes |
|---|---|---|
| POST | `/auth/signup` | `{fullName,email,password}` (password 8-72, letter+number). 201 `{user:{email,fullName}, emailConfirmationRequired, session}`. Same response for already-registered emails when confirmation is on. |
| POST | `/auth/login` | `{email,password}` -> `{user, session}`; `session = {tokenType,accessToken,refreshToken,expiresAt}`. 401 `INVALID_CREDENTIALS`, 403 `EMAIL_NOT_CONFIRMED`, 503 `AUTH_UNAVAILABLE`. |
| POST | `/auth/logout` | Idempotent. |
| GET | `/auth/me` | `{user:{id,email,fullName,school,department,level,timezone,onboardingCompleted,createdAt}}` |

## Onboarding (auth required)
| Method | Path | Notes |
|---|---|---|
| GET | `/onboarding/schools?q=` | paginated |
| GET | `/onboarding/departments?schoolId=&q=` | paginated |
| GET | `/onboarding/levels` | `{levels:[100..600]}` |
| GET | `/onboarding/courses?departmentId=&level=&q=` | paginated, plus `levels` |
| GET | `/onboarding/complete` | `{completed,schoolId,departmentId,level,timezone,enrolledCourseCount}` |
| POST | `/onboarding/complete` | `{schoolId,departmentId,level,courseIds[1..15],timezone?}`. Department must belong to school, courses to department. **Replaces** enrollments (progress is kept). `timezone` = IANA zone defining the student's streak "day" (default `Africa/Lagos`). |

## Courses and lessons (enrolled courses only; others -> 404)
| Method | Path | Notes |
|---|---|---|
| GET | `/courses` | `{id,code,title,description,level,semester,totalTopics,completedTopics,completionPercent}` |
| GET | `/courses/:courseId/topics` | `{id,courseId,title,description,position,lessonAvailable,lessonSourceTypes,completed}` |
| GET | `/courses/:courseId/lessons` | lesson summaries (no content) + `completed` |
| GET | `/topics/:topicId/lesson` | existing lesson only (never calls AI); 404 `LESSON_NOT_GENERATED` if none |
| POST | `/topics/:topicId/lesson` | get-or-generate. 200 `{lesson,generated:false}` if one exists (APPROVED preferred); 201 `{lesson,generated:true}` after generation. Errors: 429 (generation quota), 503 `AI_NOT_CONFIGURED|AI_BUSY`, 504 `AI_TIMEOUT`, 502 `AI_BAD_RESPONSE|AI_PROVIDER_ERROR`. |
| GET | `/lessons/:lessonId` | `{lesson}` |
| POST | `/lessons/:lessonId/complete` | Idempotent. `{alreadyCompleted, progress:{lessonId,courseId,completedAt,studyDate}, streak:{current,longest,lastStudyDate,studiedToday}}` |

### Lesson shape (`contentVersion: 1`)
```json
{
  "id": "uuid", "topicId": "uuid", "courseId": "uuid", "title": "string",
  "sourceType": "APPROVED | AI_GENERATED", "contentVersion": 1,
  "generatedAt": "ISO|null", "createdAt": "ISO", "completed": false,
  "content": {
    "summary": "string (<=600)",
    "explanation": "string, plain text / restricted markdown, no HTML",
    "examples": [{ "title": "string", "body": "string" }],
    "keyPoints": ["string"],
    "quiz": [{ "question": "string", "options": ["x4"], "correctIndex": 0, "explanation": "string" }]
  }
}
```
Render `content` with HTML disabled.

## Dashboard
`GET /dashboard` -> `{ today:{date,timezone,lessonsCompleted,dailyGoal,goalMet,lessons[]}, streak:{current,longest,lastStudyDate,studiedToday}, courses:[{courseId,code,title,totalTopics,completedTopics,completionPercent}], recentLessons[5], tutor:{used,limit,remaining,resetsAt} }`

**Streak rules** (recomputed from `lesson_progress.study_date` on completion and on every dashboard read; no cron): days are the student's local calendar days. Studying today preserves/extends the run; if the last study day was yesterday the streak is still alive (`studiedToday:false`); a missed full day resets `current` to 0. `longest` never decreases.

## Tutor
`POST /tutor` `{question(2-2000), courseId, topicId?, history?:[{role:"student"|"tutor",text}] (<=6)}` -> `{answer, courseId, topicId, usage:{used,limit,remaining,resetsAt}}`.
Course must be enrolled; topic must belong to it. Limit: `TUTOR_DAILY_LIMIT` (20) per user per Africa/Lagos day. At the limit: **429 `RATE_LIMITED`** with `Retry-After`, `X-RateLimit-*`, and `details:{limit,resetsAt,retryAfterSeconds}`. Failed AI calls are refunded.

## Study groups
| Method | Path | Notes |
|---|---|---|
| GET | `/groups?scope=mine\|discover&courseId=` | discover = unjoined groups in your enrolled courses |
| POST | `/groups` | `{name,description?,courseId,maxMembers?}`; must be enrolled; max 10 created per user |
| GET | `/groups/:groupId` | member list only visible to members |
| POST / DELETE | `/groups/:groupId/join` | join (enrolled in course; capacity enforced) / leave (idempotent; ownership transfers; empty group deleted) |
| GET | `/groups/:groupId/messages?limit=&before=` | members only; oldest->newest per page; `{items,hasMore,nextBefore}` |
| POST | `/groups/:groupId/messages` | `{content(1-2000)}`; members only; 10 msgs/10 s |

## Status and limitations (read before relying on this)

**Verified in the build environment:** TypeScript strict typecheck; 36 unit tests (streaks, time zones, sanitisation, lesson validation, schemas, error envelope); production `next build`; running server for auth gating, CORS/CSRF, validation and the static-page rewrite; both SQL migrations on Postgres 16 (with a mocked `auth` schema and roles) including RLS behaviour, constraints, re-run safety and plain-Postgres compatibility; the advisory-lock quota pattern under 40 concurrent sessions.

**NOT verified (no network access / engine downloads in the build environment):**
- Prisma queries at runtime (the Prisma query engine could not be downloaded, so services were type-checked but never executed against a database).
- Live Supabase Auth/Realtime, Claude API calls, Resend delivery, Sentry ingestion.
- Migrations are hand-written to Prisma's naming conventions; run `npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <url>` once to confirm zero drift.

**Design limits / not implemented:** tutor responses are not streamed; sign-in brute-force limiting relies on Supabase Auth's built-in limits; there is no admin API for uploading `APPROVED` lessons (insert via SQL/Supabase dashboard, matching the lesson shape); no frontend wiring (existing `script.js` still only logs form values and needs to call these endpoints); one lesson per topic per source type.
