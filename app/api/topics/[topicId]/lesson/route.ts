import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { AppError } from '@/lib/errors';
import { ok, readParams, route } from '@/lib/http';
import { getExistingLessonForTopic, getOrGenerateLesson } from '@/lib/services/lessons';
import { uuid } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// AI generation can take a while; Vercel needs this to allow it (Pro plan raises the cap further).
export const maxDuration = 60;

const params = z.object({ topicId: uuid });

/** Read-only: returns the topic's existing (approved preferred, else AI-generated) lesson, or 404 LESSON_NOT_GENERATED. Never calls the AI. */
export const GET = route<{ topicId: string }>(async (req, ctx) => {
  const user = await requireUser(req);
  const { topicId } = readParams(ctx.params, params);
  const lesson = await getExistingLessonForTopic(user, topicId);
  if (!lesson) throw new AppError(404, 'LESSON_NOT_GENERATED', 'No lesson exists for this topic yet. POST to this endpoint to generate one.');
  return ok({ lesson, generated: false });
});

/** Get-or-generate: returns an existing lesson without touching the AI, otherwise generates, validates and stores one. */
export const POST = route<{ topicId: string }>(async (req, ctx) => {
  const user = await requireUser(req);
  const { topicId } = readParams(ctx.params, params);
  const result = await getOrGenerateLesson(user, topicId);
  return ok(result, result.generated ? 201 : 200);
});
