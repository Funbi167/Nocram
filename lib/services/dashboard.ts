import type { User } from '@prisma/client';
import { prisma } from '../db';
import { env } from '../env';
import { getAiUsage } from '../rateLimit';
import { dateFromYmd, localDateString } from '../time';
import { completedTopicsByCourse } from './courses';
import { refreshStreak } from './progress';

const DAILY_GOAL_LESSONS = 1;

export async function getDashboard(user: User) {
  const now = new Date();
  const today = localDateString(now, user.timezone);

  // Streak is recalculated from stored completion dates on every read (no cron dependency).
  const streak = await refreshStreak(user);

  const enrollments = await prisma.enrollment.findMany({
    where: { userId: user.id },
    select: { course: { select: { id: true, code: true, title: true, level: true } } },
    orderBy: { course: { code: 'asc' } },
  });
  const courses = enrollments.map((e) => e.course);
  const courseIds = courses.map((c) => c.id);

  const [topicCounts, doneByCourse, todayRows, recentRows, tutorUsage] = await Promise.all([
    prisma.topic.groupBy({ by: ['courseId'], where: { courseId: { in: courseIds } }, _count: { _all: true } }),
    completedTopicsByCourse(user.id, courseIds),
    prisma.lessonProgress.findMany({
      where: { userId: user.id, studyDate: dateFromYmd(today) },
      orderBy: { completedAt: 'desc' },
      select: { completedAt: true, lesson: { select: { id: true, title: true, topic: { select: { courseId: true } } } } },
    }),
    prisma.lessonProgress.findMany({
      where: { userId: user.id, lesson: { topic: { courseId: { in: courseIds } } } },
      orderBy: { completedAt: 'desc' },
      take: 5,
      select: {
        completedAt: true,
        lesson: { select: { id: true, title: true, topic: { select: { id: true, title: true, course: { select: { id: true, code: true, title: true } } } } } },
      },
    }),
    getAiUsage(user.id, 'tutor', env().TUTOR_DAILY_LIMIT),
  ]);

  const totals = new Map(topicCounts.map((t) => [t.courseId, t._count._all]));

  return {
    today: {
      date: today,
      timezone: user.timezone,
      lessonsCompleted: todayRows.length,
      dailyGoal: DAILY_GOAL_LESSONS,
      goalMet: todayRows.length >= DAILY_GOAL_LESSONS,
      lessons: todayRows.map((r) => ({ lessonId: r.lesson.id, title: r.lesson.title, courseId: r.lesson.topic.courseId, completedAt: r.completedAt.toISOString() })),
    },
    streak: { current: streak.current, longest: streak.longest, lastStudyDate: streak.lastStudyDate, studiedToday: streak.studiedToday },
    courses: courses.map((c) => {
      const totalTopics = totals.get(c.id) ?? 0;
      const completedTopics = doneByCourse.get(c.id)?.size ?? 0;
      return {
        courseId: c.id,
        code: c.code,
        title: c.title,
        totalTopics,
        completedTopics,
        completionPercent: totalTopics ? Math.round((completedTopics / totalTopics) * 100) : 0,
      };
    }),
    recentLessons: recentRows.map((r) => ({
      lessonId: r.lesson.id,
      title: r.lesson.title,
      topicId: r.lesson.topic.id,
      topicTitle: r.lesson.topic.title,
      course: r.lesson.topic.course,
      completedAt: r.completedAt.toISOString(),
    })),
    tutor: tutorUsage,
  };
}
