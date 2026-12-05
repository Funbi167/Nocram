import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ok, readParams, route } from '@/lib/http';
import { completeLesson } from '@/lib/services/progress';
import { uuid } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Idempotent: repeating the call returns the original completion (`alreadyCompleted: true`) and the current streak. */
export const POST = route<{ lessonId: string }>(async (req, { params }) => {
  const user = await requireUser(req);
  const { lessonId } = readParams(params, z.object({ lessonId: uuid }));
  return ok(await completeLesson(user, lessonId));
});
