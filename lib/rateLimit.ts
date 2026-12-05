import { AIAccessStatus } from '@prisma/client';
import { advisoryXactLock, prisma } from './db';
import { Errors } from './errors';
import { APP_TIMEZONE, dayWindow } from './time';

export type AiEndpoint = 'tutor' | 'lesson.generate';

export interface AiSlot {
  id: string;
  used: number; // including this request
  limit: number;
  resetsAt: Date;
}

/** Reservations older than this are assumed to belong to a crashed request and stop counting. */
const RESERVATION_TTL_MS = 10 * 60 * 1000;

/**
 * Atomically reserves one unit of the user's daily AI quota and writes the AIAccessLog row.
 *
 * Concurrency: a per-(user,endpoint) advisory lock serialises the count+insert inside one transaction, so N parallel
 * requests can never all observe "19 used" and slip past the limit of 20. The day window is fixed to Africa/Lagos
 * (not the user's profile time zone) so it cannot be gamed by changing the profile time zone.
 *
 * Throws HTTP 429 with Retry-After / reset time when the limit is reached.
 */
export async function reserveAiSlot(userId: string, endpoint: AiEndpoint, limit: number): Promise<AiSlot> {
  const now = new Date();
  const { start, end } = dayWindow(now, APP_TIMEZONE);

  return prisma.$transaction(
    async (tx) => {
      await advisoryXactLock(tx, `ai:${userId}:${endpoint}`);

      const used = await tx.aIAccessLog.count({
        where: {
          userId,
          endpoint,
          createdAt: { gte: start, lt: end },
          OR: [
            { status: AIAccessStatus.SUCCEEDED },
            { status: AIAccessStatus.RESERVED, createdAt: { gte: new Date(now.getTime() - RESERVATION_TTL_MS) } },
          ],
        },
      });

      if (used >= limit) {
        const retryAfterSeconds = Math.max(1, Math.ceil((end.getTime() - now.getTime()) / 1000));
        throw Errors.rateLimited(
          endpoint === 'tutor'
            ? `Daily limit of ${limit} tutor messages reached. Your limit resets at the start of the next day (Africa/Lagos).`
            : `Daily limit of ${limit} lesson generations reached. Try again after the reset time.`,
          { limit, resetsAt: end.toISOString(), retryAfterSeconds },
        );
      }

      const log = await tx.aIAccessLog.create({ data: { userId, endpoint, status: AIAccessStatus.RESERVED } });
      return { id: log.id, used: used + 1, limit, resetsAt: end };
    },
    { maxWait: 5_000, timeout: 10_000 },
  );
}

/** Records token usage for a finished provider call (prompt text itself is never stored). */
export async function finalizeAiSlot(id: string, usage: { promptTokens: number; completionTokens: number }): Promise<void> {
  await prisma.aIAccessLog.update({
    where: { id },
    data: { status: AIAccessStatus.SUCCEEDED, promptTokens: usage.promptTokens, completionTokens: usage.completionTokens },
  });
}

/** Refunds the slot when the provider call failed (the failed attempt stays in the audit log but does not count). */
export async function failAiSlot(id: string, usage?: { promptTokens: number; completionTokens: number }): Promise<void> {
  try {
    await prisma.aIAccessLog.update({
      where: { id },
      data: { status: AIAccessStatus.FAILED, promptTokens: usage?.promptTokens ?? 0, completionTokens: usage?.completionTokens ?? 0 },
    });
  } catch {
    /* best effort: a stale RESERVED row expires on its own via RESERVATION_TTL_MS */
  }
}

/** Read-only usage snapshot (dashboard). */
export async function getAiUsage(userId: string, endpoint: AiEndpoint, limit: number) {
  const now = new Date();
  const { start, end } = dayWindow(now, APP_TIMEZONE);
  const used = await prisma.aIAccessLog.count({
    where: {
      userId,
      endpoint,
      createdAt: { gte: start, lt: end },
      OR: [
        { status: AIAccessStatus.SUCCEEDED },
        { status: AIAccessStatus.RESERVED, createdAt: { gte: new Date(now.getTime() - RESERVATION_TTL_MS) } },
      ],
    },
  });
  return { used, limit, remaining: Math.max(0, limit - used), resetsAt: end.toISOString() };
}
