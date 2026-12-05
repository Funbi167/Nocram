import { requireUser } from '@/lib/auth';
import { ok, paginationSchema, readQuery, route } from '@/lib/http';
import { listEnrolledCourses } from '@/lib/services/courses';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Courses the signed-in student is enrolled in (never anyone else's). */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  return ok(await listEnrolledCourses(user.id, readQuery(req, paginationSchema)));
});
