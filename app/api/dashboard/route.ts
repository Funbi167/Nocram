import { requireUser } from '@/lib/auth';
import { ok, route } from '@/lib/http';
import { getDashboard } from '@/lib/services/dashboard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route(async (req) => ok(await getDashboard(await requireUser(req))));
