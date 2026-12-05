import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ok, paginationSchema, readParams, readQuery, route } from '@/lib/http';
import { listCourseLessons } from '@/lib/services/courses';
import { uuid } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Lesson summaries (no body) for a course, with the student's completion state. Fetch one lesson for its content. */
export const GET = route<{ courseId: string }>(async (req, { params }) => {
  const user = await requireUser(req);
  const { courseId } = readParams(params, z.object({ courseId: uuid }));
  return ok(await listCourseLessons(user.id, courseId, readQuery(req, paginationSchema)));
});
