import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { ok, readJson, readParams, readQuery, route } from '@/lib/http';
import { listMessages, sendMessage } from '@/lib/services/groups';
import { messagesQuery, sendMessageSchema, uuid } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.object({ groupId: uuid });

/** Members only. History is oldest->newest within a page; use `nextBefore` as `?before=` for older pages. */
export const GET = route<{ groupId: string }>(async (req, { params }) => {
  const user = await requireUser(req);
  return ok(await listMessages(user, readParams(params, schema).groupId, readQuery(req, messagesQuery)));
});

/** Members only. New messages reach other members through Supabase Realtime (INSERT on group_messages, RLS-filtered). */
export const POST = route<{ groupId: string }>(async (req, { params }) => {
  const user = await requireUser(req);
  const { content } = await readJson(req, sendMessageSchema);
  return ok({ message: await sendMessage(user, readParams(params, schema).groupId, content) }, 201);
});
