import * as Sentry from '@sentry/nextjs';
import { Prisma, type Lesson, type User } from '@prisma/client';
import { prisma } from '../db';
import { env } from '../env';
import { AppError, Errors } from '../errors';
import { generateLessonWithClaude, AiCallError } from '../ai/lessonGenerator';
import { LessonContentSchema, type LessonContent } from '../ai/lessonSchema';
import { failAiSlot, finalizeAiSlot, reserveAiSlot } from '../rateLimit';
import { getTopicForUser } from './courses';

export interface LessonDto {
  id: string;
  topicId: string;
  courseId: string;
  title: string;
  sourceType: 'APPROVED' | 'AI_GENERATED';
  contentVersion: number;
  content: LessonContent;
  generatedAt: string | null;
  createdAt: string;
  completed: boolean;
}

export function toLessonDto(lesson: Lesson, courseId: string, completed: boolean): LessonDto {
  // Approved material may be inserted by staff outside this API, so re-validate before serving a stable shape.
  const parsed = LessonContentSchema.safeParse(lesson.content);
  if (!parsed.success) {
    Sentry.captureMessage('Stored lesson failed schema validation', { level: 'error', extra: { lessonId: lesson.id } });
    throw new AppError(500, 'LESSON_UNAVAILABLE', 'This lesson is temporarily unavailable.');
  }
  return {
    id: lesson.id,
    topicId: lesson.topicId,
    courseId,
    title: lesson.title,
    sourceType: lesson.sourceType,
    contentVersion: lesson.contentVersion,
    content: parsed.data,
    generatedAt: lesson.generatedAt?.toISOString() ?? null,
    createdAt: lesson.createdAt.toISOString(),
    completed,
  };
}

/** Prefers approved course material over AI-generated lessons (enum order: APPROVED < AI_GENERATED). */
async function findBestLesson(topicId: string): Promise<Lesson | null> {
  return prisma.lesson.findFirst({ where: { topicId }, orderBy: { sourceType: 'asc' } });
}

async function isCompleted(userId: string, lessonId: string) {
  return (await prisma.lessonProgress.count({ where: { userId, lessonId } })) > 0;
}

/** Lesson for a topic if one already exists. Never calls the AI. */
export async function getExistingLessonForTopic(user: User, topicId: string): Promise<LessonDto | null> {
  const topic = await getTopicForUser(user.id, topicId);
  const lesson = await findBestLesson(topic.id);
  return lesson ? toLessonDto(lesson, topic.courseId, await isCompleted(user.id, lesson.id)) : null;
}

/**
 * Get-or-generate:
 *  1. return an existing approved/generated lesson if there is one (no AI call, no quota use);
 *  2. otherwise reserve per-user generation quota (abuse guard), call Claude, validate + normalise, persist.
 * The (topicId, sourceType) unique constraint makes concurrent generations converge on a single stored lesson.
 */
export async function getOrGenerateLesson(user: User, topicId: string): Promise<{ lesson: LessonDto; generated: boolean }> {
  const topic = await getTopicForUser(user.id, topicId);

  const existing = await findBestLesson(topic.id);
  if (existing) return { lesson: toLessonDto(existing, topic.courseId, await isCompleted(user.id, existing.id)), generated: false };

  const slot = await reserveAiSlot(user.id, 'lesson.generate', env().LESSON_GEN_DAILY_LIMIT);

  // Another request may have finished generating while we waited for the quota lock: reuse it and refund the slot.
  const raced = await findBestLesson(topic.id);
  if (raced) {
    await failAiSlot(slot.id);
    return { lesson: toLessonDto(raced, topic.courseId, await isCompleted(user.id, raced.id)), generated: false };
  }

  try {
    const gen = await generateLessonWithClaude({
      courseCode: topic.course.code,
      courseTitle: topic.course.title,
      level: topic.course.level,
      departmentName: topic.course.department.name,
      schoolName: topic.course.department.school.name,
      topicTitle: topic.title,
      topicDescription: topic.description,
    });

    let saved: Lesson;
    try {
      saved = await prisma.lesson.create({
        data: {
          topicId: topic.id,
          title: gen.draft.title,
          content: gen.draft.content as unknown as Prisma.InputJsonValue,
          sourceType: 'AI_GENERATED',
          model: gen.model,
          generatedAt: new Date(),
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const winner = await findBestLesson(topic.id);
        if (!winner) throw err;
        saved = winner;
      } else {
        throw err;
      }
    }
    await finalizeAiSlot(slot.id, { promptTokens: gen.promptTokens, completionTokens: gen.completionTokens });
    return { lesson: toLessonDto(saved, topic.courseId, await isCompleted(user.id, saved.id)), generated: true };
  } catch (err) {
    await failAiSlot(slot.id, err instanceof AiCallError ? err.usage : undefined);
    throw err;
  }
}

/** Lesson by id, only if its course is one the user is enrolled in. */
export async function getLessonForUser(userId: string, lessonId: string): Promise<LessonDto> {
  const lesson = await prisma.lesson.findFirst({
    where: { id: lessonId, topic: { course: { enrollments: { some: { userId } } } } },
    include: { topic: { select: { courseId: true } } },
  });
  if (!lesson) throw Errors.notFound('Lesson');
  const { topic, ...rest } = lesson;
  return toLessonDto(rest, topic.courseId, await isCompleted(userId, lesson.id));
}
