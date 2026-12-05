import { requireUser } from '@/lib/auth';
import { ok, paginationSchema, readQuery, route } from '@/lib/http';
import { listSchools } from '@/lib/services/onboarding';
import { schoolsQuery } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser(req);
  const p = readQuery(req, paginationSchema);
  const { q } = readQuery(req, schoolsQuery);
  return ok(await listSchools(p, q || undefined));
});
