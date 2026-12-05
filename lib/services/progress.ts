import type { Prisma, User } from '@prisma/client';
import { advisoryXactLock, prisma } from '../db';
import { Errors } from '../errors';
import { computeStreak, type StreakResult } from '../streak';
import { dateFromYmd, localDateString, ymdFromDbDate } from '../time';

/**
 * Recomputes the streak from persisted lesson_progress.study_date values and upserts the streaks row.
 * Pure function of stored data + "today" in the student's zone: safe to call any number of times, no cron needed.
 * Callers hold the per-user advisory lock (see below) so concurrent recalculations cannot interleave.
 */
export async function recalculateStreak(db: Prisma.TransactionClient, userId: string, tz: string, now = new Date()): Promise<StreakResult> {
  const [rows, previous] = await Promise.all([
    db.lessonProgress.findMany({ where: { userId }, select: { studyDate: true }, distinct: ['studyDate'], orderBy: { studyDate: 'asc' } }),
    db.streak.findUnique({ where: { userId }, select: { longestStreak: true } }),
  ]);
  const result = computeStreak(rows.map((r) => ymdFromDbDate(r.studyDate)), localDateString(now, tz), previous?.longestStreak ?? 0);
  const data = {
    currentStreak: result.current,
    longestStreak: result.longest,
    lastStudyDate: result.lastStudyDate ? dateFromYmd(result.lastStudyDate) : null,
  };
  await db.streak.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return result;
}

export async function refreshStreak(user: Pick<User, 'id' | 'timezone'>): Promise<StreakResult> {
  return prisma.$transaction(
    async (tx) => {
      await advisoryXactLock(tx, `streak:${user.id}`);
      return recalculateStreak(tx, user.id, user.timezone);
    },
    { maxWait: 5_000, timeout: 10_000 },
  );
}

/**
 * Marks a lesson complete. Idempotent: retries (or double taps) return the original progress row and never create a
 * duplicate - guaranteed by the (user_id, lesson_id) unique key plus a per-user advisory lock around check+insert.
 * The first completion fixes the study date (student's local calendar day at that moment).
 */
export async function completeLesson(user: User, lessonId: string) {
  // Ownership: the lesson must belong to a course the user is enrolled in (else 404, no existence leak).
  const lesson = await prisma.lesson.findFirst({
    where: { id: lessonId, topic: { course: { enrollments: { some: { userId: user.id } } } } },
    select: { id: true, topic: { select: { courseId: true } } },
  });
  if (!lesson) throw Errors.notFound('Lesson');

  const now = new Date();
  const studyDate = localDateString(now, user.timezone);

  return prisma.$transaction(
    async (tx) => {
      await advisoryXactLock(tx, `streak:${user.id}`);
      const existing = await tx.lessonProgress.findUnique({ where: { userId_lessonId: { userId: user.id, lessonId } } });
      const progress =
        existing ??
        (await tx.lessonProgress.create({
          data: { userId: user.id, lessonId, studyDate: dateFromYmd(studyDate), completedAt: now },
        }));
      const streak = await recalculateStreak(tx, user.id, user.timezone, now);
      return {
        alreadyCompleted: Boolean(existing),
        progress: {
          lessonId,
          courseId: lesson.topic.courseId,
          completedAt: progress.completedAt.toISOString(),
          studyDate: ymdFromDbDate(progress.studyDate),
        },
        streak: { current: streak.current, longest: streak.longest, lastStudyDate: streak.lastStudyDate, studiedToday: streak.studiedToday },
      };
    },
    { maxWait: 5_000, timeout: 10_000 },
  );
}
