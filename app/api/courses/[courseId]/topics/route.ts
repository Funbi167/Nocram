import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ok, paginationSchema, readParams, readQuery, route } from '@/lib/http';
import { listTopics } from '@/lib/services/courses';
import { uuid } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route<{ courseId: string }>(async (req, { params }) => {
  const user = await requireUser(req);
  const { courseId } = readParams(params, z.object({ courseId: uuid }));
  return ok(await listTopics(user.id, courseId, readQuery(req, paginationSchema)));
});
