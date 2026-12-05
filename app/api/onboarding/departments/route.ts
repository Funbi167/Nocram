import { requireUser } from '@/lib/auth';
import { ok, paginationSchema, readQuery, route } from '@/lib/http';
import { listDepartments } from '@/lib/services/onboarding';
import { departmentsQuery } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser(req);
  const p = readQuery(req, paginationSchema);
  const { schoolId, q } = readQuery(req, departmentsQuery);
  return ok(await listDepartments(schoolId, p, q || undefined));
});
