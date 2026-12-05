import type { User } from '@prisma/client';
import { prisma } from '../db';
import { Errors } from '../errors';
import { sendWelcomeEmail } from '../email';
import { pageArgs, paginated, type Pagination } from '../http';

export const LEVELS = [100, 200, 300, 400, 500, 600] as const;

const contains = (q?: string) => (q ? { contains: q, mode: 'insensitive' as const } : undefined);

export async function listSchools(p: Pagination, q?: string) {
  const where = { name: contains(q) };
  const [total, rows] = await Promise.all([
    prisma.school.count({ where }),
    prisma.school.findMany({ where, orderBy: { name: 'asc' }, ...pageArgs(p), select: { id: true, name: true, shortName: true, state: true } }),
  ]);
  return paginated(rows, total, p);
}

export async function listDepartments(schoolId: string, p: Pagination, q?: string) {
  const where = { schoolId, name: contains(q) };
  const [total, rows] = await Promise.all([
    prisma.department.count({ where }),
    prisma.department.findMany({ where, orderBy: { name: 'asc' }, ...pageArgs(p), select: { id: true, schoolId: true, name: true } }),
  ]);
  return paginated(rows, total, p);
}

export async function listCoursesForOnboarding(departmentId: string, p: Pagination, opts: { level?: number; q?: string }) {
  const where = {
    departmentId,
    ...(opts.level ? { level: opts.level } : {}),
    ...(opts.q ? { OR: [{ title: contains(opts.q) }, { code: contains(opts.q) }] } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.course.count({ where }),
    prisma.course.findMany({
      where,
      orderBy: [{ level: 'asc' }, { code: 'asc' }],
      ...pageArgs(p),
      select: { id: true, departmentId: true, code: true, title: true, level: true, semester: true },
    }),
  ]);
  return paginated(rows, total, p);
}

export async function getOnboardingStatus(user: User) {
  const enrolledCourseCount = await prisma.enrollment.count({ where: { userId: user.id } });
  return {
    completed: user.onboardingCompleted,
    schoolId: user.schoolId,
    departmentId: user.departmentId,
    level: user.level,
    timezone: user.timezone,
    enrolledCourseCount,
  };
}

/**
 * Saves school/department/level and REPLACES the student's enrollments with `courseIds`.
 * Replacing enrollments never deletes lesson progress or streak history.
 * The user id comes from the session; every referenced id is verified against the department/school hierarchy.
 */
export async function completeOnboarding(
  user: User,
  input: { schoolId: string; departmentId: string; level: number; courseIds: string[]; timezone?: string },
) {
  const courseIds = Array.from(new Set(input.courseIds));

  const department = await prisma.department.findFirst({ where: { id: input.departmentId, schoolId: input.schoolId }, select: { id: true } });
  if (!department) throw Errors.badRequest('That department does not belong to the selected school.', 'INVALID_DEPARTMENT');

  const courses = await prisma.course.findMany({ where: { id: { in: courseIds }, departmentId: input.departmentId }, select: { id: true } });
  if (courses.length !== courseIds.length) {
    throw Errors.badRequest('One or more courses are not offered by the selected department.', 'INVALID_COURSES');
  }

  const wasCompleted = user.onboardingCompleted;
  const updated = await prisma.$transaction(async (tx) => {
    await tx.enrollment.deleteMany({ where: { userId: user.id, courseId: { notIn: courseIds } } });
    await tx.enrollment.createMany({ data: courseIds.map((courseId) => ({ userId: user.id, courseId })), skipDuplicates: true });
    return tx.user.update({
      where: { id: user.id },
      data: {
        schoolId: input.schoolId,
        departmentId: input.departmentId,
        level: input.level,
        onboardingCompleted: true,
        ...(input.timezone ? { timezone: input.timezone } : {}),
      },
    });
  });

  if (!wasCompleted) await sendWelcomeEmail(updated.email, updated.fullName);
  return getOnboardingStatus(updated);
}

/** Current-user profile returned by GET /api/auth/me and the auth endpoints. */
export async function getMe(user: User) {
  const full = await prisma.user.findUnique({
    where: { id: user.id },
    select: { school: { select: { id: true, name: true, shortName: true } }, department: { select: { id: true, name: true } } },
  });
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    school: full?.school ?? null,
    department: full?.department ?? null,
    level: user.level,
    timezone: user.timezone,
    onboardingCompleted: user.onboardingCompleted,
    createdAt: user.createdAt.toISOString(),
  };
}
