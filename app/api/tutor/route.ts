import { requireUser } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/http';
import { askTutor } from '@/lib/services/tutor';
import { tutorSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Free tier: 20 tutor messages per user per day (TUTOR_DAILY_LIMIT). 429 + Retry-After + resetsAt when exhausted. */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  const input = await readJson(req, tutorSchema);
  const result = await askTutor(user, input);
  return ok(result, 200, {
    'X-RateLimit-Limit': String(result.usage.limit),
    'X-RateLimit-Remaining': String(result.usage.remaining),
    'X-RateLimit-Reset': result.usage.resetsAt,
  });
});
