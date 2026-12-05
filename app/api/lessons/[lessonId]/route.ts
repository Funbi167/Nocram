import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ok, readParams, route } from '@/lib/http';
import { getLessonForUser } from '@/lib/services/lessons';
import { uuid } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route<{ lessonId: string }>(async (req, { params }) => {
  const user = await requireUser(req);
  const { lessonId } = readParams(params, z.object({ lessonId: uuid }));
  return ok({ lesson: await getLessonForUser(user.id, lessonId) });
});
