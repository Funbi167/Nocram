import { requireUser } from '@/lib/auth';
import { ok, route } from '@/lib/http';
import { getMe } from '@/lib/services/onboarding';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async (req) => ok({ user: await getMe(await requireUser(req)) }));
