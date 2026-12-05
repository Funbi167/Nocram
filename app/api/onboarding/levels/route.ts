import { requireUser } from '@/lib/auth';
import { ok, route } from '@/lib/http';
import { LEVELS } from '@/lib/services/onboarding';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async (req) => {
  await requireUser(req);
  return ok({ levels: LEVELS });
});
