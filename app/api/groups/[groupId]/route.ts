import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ok, readParams, route } from '@/lib/http';
import { getGroup } from '@/lib/services/groups';
import { uuid } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = route<{ groupId: string }>(async (req, { params }) => {
  const user = await requireUser(req);
  const { groupId } = readParams(params, z.object({ groupId: uuid }));
  return ok({ group: await getGroup(user, groupId) });
});
