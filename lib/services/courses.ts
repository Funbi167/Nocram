import { prisma } from '../db';
import { Errors } from '../errors';
import { pageArgs, paginated, type Pagination } from '../http';

const courseWithOrg = { department: { include: { school: true } } } as const;

/** Returns the course only if the user is enrolled in it; otherwise 404 (no existence leak). */
export async function assertEnrolled(userId: string, courseId: string) {
  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
    include: { course: { include: courseWithOrg } },
  });
  if (!enrollment) throw Errors.notFound('Course');
  return enrollment.course;
}

/** Single-query ownership check: the topic is returned only when its course is one the user is enrolled in. */
export async function getTopicForUser(userId: string, topicId: string) {
  const topic = await prisma.topic.findFirst({
    where: { id: topicId, course: { enrollments: { some: { userId } } } },
    include: { course: { include: courseWithOrg } },
  });
  if (!topic) throw Errors.notFound('Topic');
  return topic;
}

/** courseId -> set of topicIds in which the user completed at least one lesson. */
export async function completedTopicsByCourse(userId: string, courseIds: string[]) {
  const rows = await prisma.lessonProgress.findMany({
    where: { userId, lesson: { topic: { courseId: { in: courseIds } } } },
    select: { lesson: { select: { topicId: true, topic: { select: { courseId: true } } } } },
  });
  const map = new Map<string, Set<string>>();
  for (const r of rows) {
    const set = map.get(r.lesson.topic.courseId) ?? new Set<string>();
    set.add(r.lesson.topicId);
    map.set(r.lesson.topic.courseId, set);
  }
  return map;
}

export async function listEnrolledCourses(userId: string, p: Pagination) {
  const where = { enrollments: { some: { userId } } };
  const [total, courses] = await Promise.all([
    prisma.course.count({ where }),
    prisma.course.findMany({
      where,
      orderBy: [{ level: 'asc' }, { code: 'asc' }],
      ...pageArgs(p),
      select: { id: true, code: true, title: true, description: true, level: true, semester: true, _count: { select: { topics: true } } },
    }),
  ]);
  const done = await completedTopicsByCourse(userId, courses.map((c) => c.id));
  const items = courses.map(({ _count, ...c }) => {
    const completedTopics = done.get(c.id)?.size ?? 0;
    return {
      ...c,
      totalTopics: _count.topics,
      completedTopics,
      completionPercent: _count.topics ? Math.round((completedTopics / _count.topics) * 100) : 0,
    };
  });
  return paginated(items, total, p);
}

export async function listTopics(userId: string, courseId: string, p: Pagination) {
  await assertEnrolled(userId, courseId);
  const [total, topics] = await Promise.all([
    prisma.topic.count({ where: { courseId } }),
    prisma.topic.findMany({
      where: { courseId },
      orderBy: { position: 'asc' },
      ...pageArgs(p),
      select: { id: true, title: true, description: true, position: true, lessons: { select: { id: true, sourceType: true } } },
    }),
  ]);
  const done = (await completedTopicsByCourse(userId, [courseId])).get(courseId) ?? new Set<string>();
  const items = topics.map(({ lessons, ...t }) => ({
    ...t,
    courseId,
    lessonAvailable: lessons.length > 0,
    lessonSourceTypes: lessons.map((l) => l.sourceType),
    completed: done.has(t.id),
  }));
  return paginated(items, total, p);
}

export async function listCourseLessons(userId: string, courseId: string, p: Pagination) {
  await assertEnrolled(userId, courseId);
  const where = { topic: { courseId } };
  const [total, lessons] = await Promise.all([
    prisma.lesson.count({ where }),
    prisma.lesson.findMany({
      where,
      orderBy: [{ topic: { position: 'asc' } }, { sourceType: 'asc' }],
      ...pageArgs(p),
      select: {
        id: true, topicId: true, title: true, sourceType: true, generatedAt: true, createdAt: true,
        progress: { where: { userId }, select: { completedAt: true } },
      },
    }),
  ]);
  const items = lessons.map(({ progress, ...l }) => ({
    ...l,
    courseId,
    completed: progress.length > 0,
    completedAt: progress[0]?.completedAt ?? null,
  }));
  return paginated(items, total, p);
}
