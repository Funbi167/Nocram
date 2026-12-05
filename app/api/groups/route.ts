import { requireUser } from '@/lib/auth';
import { ok, paginationSchema, readJson, readQuery, route } from '@/lib/http';
import { createGroup, listGroups } from '@/lib/services/groups';
import { createGroupSchema, groupsQuery } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** ?scope=mine (default) lists joined groups; ?scope=discover lists joinable groups for the student's enrolled courses. */
export const GET = route(async (req) => {
  const user = await requireUser(req);
  const p = readQuery(req, paginationSchema);
  return ok(await listGroups(user, p, readQuery(req, groupsQuery)));
});

export const POST = route(async (req) => {
  const user = await requireUser(req);
  return ok({ group: await createGroup(user, await readJson(req, createGroupSchema)) }, 201);
});
