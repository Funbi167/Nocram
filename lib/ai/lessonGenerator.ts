import { AppError } from '../errors';
import { env } from '../env';
import { getAnthropic, modelFor, toSafeAiError } from './client';
import { LESSON_TOOL_INPUT_SCHEMA, normalizeLessonDraft, type LessonDraft } from './lessonSchema';

/** A safe AppError that also carries whatever token usage was incurred before failing (for the audit log). */
export class AiCallError extends AppError {
  constructor(base: AppError, public readonly usage: { promptTokens: number; completionTokens: number }) {
    super(base.status, base.code, base.message, base.details, base.headers);
  }
}

export interface GeneratedLesson {
  draft: LessonDraft;
  model: string;
  promptTokens: number;
  completionTokens: number;
}

const SYSTEM = [
  'You write short, accurate daily lessons for Nigerian university students.',
  'Teach the requested topic for the given course, department and level. Prefer clear explanations, worked examples, and,',
  'where natural, examples relevant to Nigeria. Be factually careful: do not invent citations, statistics or syllabus claims.',
  'Output plain text or simple markdown only - never HTML. Aim for a 10-15 minute study session.',
  'Always respond by calling the submit_lesson tool exactly once.',
].join(' ');

export async function generateLessonWithClaude(input: {
  courseCode: string;
  courseTitle: string;
  level: number;
  departmentName: string;
  schoolName: string;
  topicTitle: string;
  topicDescription: string | null;
}): Promise<GeneratedLesson> {
  const model = modelFor('lesson');
  const e = env();
  const anthropic = getAnthropic();

  const userPrompt = [
    `Course: ${input.courseCode} - ${input.courseTitle} (${input.level} level)`,
    `Department: ${input.departmentName}, ${input.schoolName}`,
    `Topic: ${input.topicTitle}`,
    input.topicDescription ? `Topic notes: ${input.topicDescription}` : '',
    'Write the lesson: a short summary, a clear explanation, 1-3 worked examples, 3-6 key points, and 3-5 multiple-choice quiz questions (4 options each).',
  ].filter(Boolean).join('\n');

  let promptTokens = 0;
  let completionTokens = 0;

  // One retry only for unusable output (validation failure). Provider errors are not retried here (SDK already retried).
  for (let attempt = 1; attempt <= 2; attempt++) {
    let response;
    try {
      response = await anthropic.messages.create({
        model,
        max_tokens: e.AI_LESSON_MAX_TOKENS,
        system: SYSTEM,
        tools: [
          {
            name: 'submit_lesson',
            description: 'Submit the finished lesson.',
            input_schema: LESSON_TOOL_INPUT_SCHEMA as unknown as { type: 'object'; properties: Record<string, unknown> },
          },
        ],
        tool_choice: { type: 'tool', name: 'submit_lesson' },
        messages: [{ role: 'user', content: userPrompt }],
      });
    } catch (err) {
      throw new AiCallError(toSafeAiError(err), { promptTokens, completionTokens });
    }
    promptTokens += response.usage.input_tokens;
    completionTokens += response.usage.output_tokens;

    const block = response.content.find((b) => b.type === 'tool_use' && b.name === 'submit_lesson');
    try {
      if (!block || block.type !== 'tool_use') throw new AppError(502, 'AI_BAD_RESPONSE', 'The AI returned an unusable lesson. Please try again.');
      return { draft: normalizeLessonDraft(block.input), model, promptTokens, completionTokens };
    } catch (err) {
      if (attempt === 2) {
        throw err instanceof AppError ? new AiCallError(err, { promptTokens, completionTokens }) : err;
      }
    }
  }
  throw new AppError(502, 'AI_BAD_RESPONSE', 'The AI returned an unusable lesson. Please try again.');
}
