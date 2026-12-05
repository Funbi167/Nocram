import { requireUser } from '@/lib/auth';
import { ok, paginationSchema, readQuery, route } from '@/lib/http';
import { LEVELS, listCoursesForOnboarding } from '@/lib/services/onboarding';
import { coursesQuery } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Lists selectable courses for a department. `levels` is returned alongside so the UI needs no separate call. */
export const GET = route(async (req) => {
  await requireUser(req);
  const p = readQuery(req, paginationSchema);
  const { departmentId, level, q } = readQuery(req, coursesQuery);
  const result = await listCoursesForOnboarding(departmentId, p, { level, q: q || undefined });
  return ok({ ...result, levels: LEVELS });
});
