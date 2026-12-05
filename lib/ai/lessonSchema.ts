import { z } from 'zod';
import { AppError } from '../errors';
import { deepSanitize } from '../sanitize';

/**
 * Stable lesson content contract (contentVersion 1). Text fields are plain text / restricted markdown (no raw HTML).
 * This shape is returned verbatim by the lesson endpoints and documented in docs/API.md.
 */
export const LessonContentSchema = z.object({
  summary: z.string().min(10).max(600),
  explanation: z.string().min(100).max(8000),
  examples: z
    .array(z.object({ title: z.string().min(1).max(120), body: z.string().min(10).max(2000) }))
    .min(1)
    .max(5),
  keyPoints: z.array(z.string().min(3).max(300)).min(3).max(8),
  quiz: z
    .array(
      z.object({
        question: z.string().min(5).max(500),
        options: z.array(z.string().min(1).max(200)).length(4),
        correctIndex: z.number().int().min(0).max(3),
        explanation: z.string().min(1).max(600),
      }),
    )
    .max(5)
    .default([]),
});

export type LessonContent = z.infer<typeof LessonContentSchema>;

export const LessonDraftSchema = z.object({ title: z.string().min(3).max(150), content: LessonContentSchema });
export type LessonDraft = z.infer<typeof LessonDraftSchema>;

/** JSON-schema twin of LessonDraftSchema, given to the model as a forced tool so output is structured. */
export const LESSON_TOOL_INPUT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Short lesson title.' },
    content: {
      type: 'object',
      properties: {
        summary: { type: 'string', description: '1-2 sentence overview (max 600 chars).' },
        explanation: { type: 'string', description: 'Clear explanation in plain text or simple markdown. No HTML.' },
        examples: {
          type: 'array',
          minItems: 1,
          maxItems: 5,
          items: {
            type: 'object',
            properties: { title: { type: 'string' }, body: { type: 'string' } },
            required: ['title', 'body'],
          },
        },
        keyPoints: { type: 'array', minItems: 3, maxItems: 8, items: { type: 'string' } },
        quiz: {
          type: 'array',
          maxItems: 5,
          items: {
            type: 'object',
            properties: {
              question: { type: 'string' },
              options: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'string' } },
              correctIndex: { type: 'integer', minimum: 0, maximum: 3 },
              explanation: { type: 'string' },
            },
            required: ['question', 'options', 'correctIndex', 'explanation'],
          },
        },
      },
      required: ['summary', 'explanation', 'examples', 'keyPoints', 'quiz'],
    },
  },
  required: ['title', 'content'],
} as const;

/** Sanitise -> validate -> normalise. Throws AI_BAD_RESPONSE (safe message) when the model output is unusable. */
export function normalizeLessonDraft(raw: unknown): LessonDraft {
  const parsed = LessonDraftSchema.safeParse(deepSanitize(raw));
  if (!parsed.success) {
    throw new AppError(502, 'AI_BAD_RESPONSE', 'The AI returned an unusable lesson. Please try again.');
  }
  const { title, content } = parsed.data;

  const seen = new Set<string>();
  const keyPoints = content.keyPoints.filter((k) => {
    const key = k.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // Drop malformed quiz items (duplicate options make "the correct answer" ambiguous) instead of failing the lesson.
  const quiz = content.quiz.filter((q) => new Set(q.options.map((o) => o.toLowerCase())).size === q.options.length);

  if (keyPoints.length < 3) {
    throw new AppError(502, 'AI_BAD_RESPONSE', 'The AI returned an unusable lesson. Please try again.');
  }
  return { title, content: { ...content, keyPoints, quiz } };
}
