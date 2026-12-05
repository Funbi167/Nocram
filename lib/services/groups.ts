import { GroupRole, Prisma, type User } from '@prisma/client';
import { advisoryXactLock, prisma } from '../db';
import { AppError, Errors } from '../errors';
import { pageArgs, paginated, type Pagination } from '../http';
import { cleanChatText } from '../sanitize';
import { assertEnrolled } from './courses';

const MAX_GROUPS_CREATED_PER_USER = 10;
const MESSAGE_BURST = { count: 10, windowMs: 10_000 };

const groupSelect = {
  id: true, name: true, description: true, courseId: true, maxMembers: true, createdAt: true,
  course: { select: { code: true, title: true } },
  _count: { select: { members: true } },
} satisfies Prisma.StudyGroupSelect;

function shape<T extends { _count: { members: number } }>(g: T, isMember: boolean) {
  const { _count, ...rest } = g;
  return { ...rest, memberCount: _count.members, isMember };
}

export async function listGroups(user: User, p: Pagination, opts: { scope: 'mine' | 'discover'; courseId?: string }) {
  const base: Prisma.StudyGroupWhereInput =
    opts.scope === 'mine'
      ? { members: { some: { userId: user.id } } }
      : // discover: only groups of courses the student is enrolled in, that they have not joined yet
        { course: { enrollments: { some: { userId: user.id } } }, members: { none: { userId: user.id } } };
  const where: Prisma.StudyGroupWhereInput = { ...base, ...(opts.courseId ? { courseId: opts.courseId } : {}) };

  const [total, rows] = await Promise.all([
    prisma.studyGroup.count({ where }),
    prisma.studyGroup.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(p), select: groupSelect }),
  ]);
  return paginated(rows.map((g) => shape(g, opts.scope === 'mine')), total, p);
}

export async function createGroup(user: User, input: { name: string; description?: string; courseId: string; maxMembers: number }) {
  await assertEnrolled(user.id, input.courseId); // can only create groups for own courses

  return prisma.$transaction(async (tx) => {
    await advisoryXactLock(tx, `group-create:${user.id}`);
    const made = await tx.studyGroup.count({ where: { createdById: user.id } });
    if (made >= MAX_GROUPS_CREATED_PER_USER) {
      throw new AppError(409, 'GROUP_LIMIT_REACHED', `You can create at most ${MAX_GROUPS_CREATED_PER_USER} study groups.`);
    }
    const group = await tx.studyGroup.create({
      data: {
        name: input.name,
        description: input.description || null,
        courseId: input.courseId,
        createdById: user.id,
        maxMembers: input.maxMembers,
        members: { create: { userId: user.id, role: GroupRole.OWNER } },
      },
      select: groupSelect,
    });
    return shape(group, true);
  });
}

/** A group is visible to its members and to students enrolled in its course; anyone else gets 404. */
async function getVisibleGroup(userId: string, groupId: string) {
  const group = await prisma.studyGroup.findFirst({
    where: { id: groupId, OR: [{ members: { some: { userId } } }, { course: { enrollments: { some: { userId } } } }] },
    select: groupSelect,
  });
  if (!group) throw Errors.notFound('Study group');
  return group;
}

export async function getGroup(user: User, groupId: string) {
  const group = await getVisibleGroup(user.id, groupId);
  const membership = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId: user.id } } });
  const base = shape(group, Boolean(membership));
  if (!membership) return { ...base, myRole: null, members: null }; // member list is members-only
  const members = await prisma.groupMember.findMany({
    where: { groupId },
    orderBy: { joinedAt: 'asc' },
    take: 200,
    select: { role: true, joinedAt: true, user: { select: { id: true, fullName: true } } },
  });
  return {
    ...base,
    myRole: membership.role,
    members: members.map((m) => ({ userId: m.user.id, fullName: m.user.fullName, role: m.role, joinedAt: m.joinedAt })),
  };
}

export async function joinGroup(user: User, groupId: string) {
  await getVisibleGroup(user.id, groupId); // enrolled in the course or already a member
  return prisma.$transaction(async (tx) => {
    await advisoryXactLock(tx, `group:${groupId}`); // serialises joins so capacity cannot be exceeded
    const group = await tx.studyGroup.findUnique({ where: { id: groupId }, select: { maxMembers: true } });
    if (!group) throw Errors.notFound('Study group');
    const existing = await tx.groupMember.findUnique({ where: { groupId_userId: { groupId, userId: user.id } } });
    if (existing) return { joined: false, alreadyMember: true };
    const count = await tx.groupMember.count({ where: { groupId } });
    if (count >= group.maxMembers) throw new AppError(409, 'GROUP_FULL', 'This study group is full.');
    await tx.groupMember.create({ data: { groupId, userId: user.id, role: GroupRole.MEMBER } });
    return { joined: true, alreadyMember: false };
  });
}

export async function leaveGroup(user: User, groupId: string) {
  return prisma.$transaction(async (tx) => {
    await advisoryXactLock(tx, `group:${groupId}`);
    const me = await tx.groupMember.findUnique({ where: { groupId_userId: { groupId, userId: user.id } } });
    if (!me) return { left: false, groupDeleted: false }; // idempotent
    await tx.groupMember.delete({ where: { id: me.id } });

    const next = await tx.groupMember.findFirst({ where: { groupId }, orderBy: { joinedAt: 'asc' } });
    if (!next) {
      await tx.studyGroup.delete({ where: { id: groupId } }); // last member left: remove empty group (cascades messages)
      return { left: true, groupDeleted: true };
    }
    if (me.role === GroupRole.OWNER) {
      await tx.groupMember.update({ where: { id: next.id }, data: { role: GroupRole.OWNER } }); // hand over ownership
    }
    return { left: true, groupDeleted: false };
  });
}

async function requireMember(userId: string, groupId: string) {
  const membership = await prisma.groupMember.findUnique({ where: { groupId_userId: { groupId, userId } } });
  if (membership) return membership;
  const exists = await prisma.studyGroup.count({ where: { id: groupId } });
  if (!exists) throw Errors.notFound('Study group');
  throw new AppError(403, 'NOT_A_MEMBER', 'Join this study group to read or send messages.');
}

const messageSelect = { id: true, groupId: true, userId: true, content: true, createdAt: true, user: { select: { fullName: true } } } as const;

function toMessage(m: { id: string; groupId: string; userId: string; content: string; createdAt: Date; user: { fullName: string } }) {
  return { id: m.id, groupId: m.groupId, userId: m.userId, senderName: m.user.fullName, content: m.content, createdAt: m.createdAt.toISOString() };
}

/** History is returned oldest -> newest within the page; pass `nextBefore` as `before` to load older pages. */
export async function listMessages(user: User, groupId: string, opts: { limit: number; before?: string }) {
  await requireMember(user.id, groupId);

  let cursorWhere: Prisma.GroupMessageWhereInput = {};
  if (opts.before) {
    const cursor = await prisma.groupMessage.findFirst({ where: { id: opts.before, groupId }, select: { id: true, createdAt: true } });
    if (!cursor) throw Errors.badRequest('Unknown message cursor.', 'INVALID_CURSOR');
    cursorWhere = { OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }] };
  }
  const rows = await prisma.groupMessage.findMany({
    where: { groupId, ...cursorWhere },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: opts.limit + 1,
    select: messageSelect,
  });
  const hasMore = rows.length > opts.limit;
  const page = rows.slice(0, opts.limit);
  return {
    items: page.reverse().map(toMessage),
    hasMore,
    nextBefore: hasMore ? page[0]?.id ?? null : null, // after reverse, page[0] is the oldest returned message
  };
}

export async function sendMessage(user: User, groupId: string, rawContent: string) {
  await requireMember(user.id, groupId);
  const content = cleanChatText(rawContent);
  if (!content) throw Errors.badRequest('Message cannot be empty.', 'EMPTY_MESSAGE');

  const recent = await prisma.groupMessage.count({
    where: { userId: user.id, createdAt: { gte: new Date(Date.now() - MESSAGE_BURST.windowMs) } },
  });
  if (recent >= MESSAGE_BURST.count) {
    const retryAfterSeconds = Math.ceil(MESSAGE_BURST.windowMs / 1000);
    throw Errors.rateLimited('You are sending messages too quickly. Slow down.', {
      limit: MESSAGE_BURST.count,
      resetsAt: new Date(Date.now() + MESSAGE_BURST.windowMs).toISOString(),
      retryAfterSeconds,
    });
  }

  // The INSERT is what Supabase Realtime broadcasts (Postgres Changes) to other members, filtered by RLS.
  const message = await prisma.groupMessage.create({ data: { groupId, userId: user.id, content }, select: messageSelect });
  return toMessage(message);
}
