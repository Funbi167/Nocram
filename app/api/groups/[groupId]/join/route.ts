import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ok, readParams, route } from '@/lib/http';
import { joinGroup, leaveGroup } from '@/lib/services/groups';
import { uuid } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ groupId: uuid });

/** Join (idempotent). Only students enrolled in the group's course can join. */
export const POST = route<{ groupId: string }>(async (req, { params }) => {
  const user = await requireUser(req);
  return ok(await joinGroup(user, readParams(params, schema).groupId));
});

/** Leave (idempotent). Ownership passes to the longest-standing member; the last member leaving deletes the group. */
export const DELETE = route<{ groupId: string }>(async (req, { params }) => {
  const user = await requireUser(req);
  return ok(await leaveGroup(user, readParams(params, schema).groupId));
});
