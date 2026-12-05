import Anthropic from '@anthropic-ai/sdk';
import * as Sentry from '@sentry/nextjs';
import { env } from '../env';
import { AppError } from '../errors';

let client: Anthropic | undefined;

export function getAnthropic(): Anthropic {
  const e = env();
  if (!e.ANTHROPIC_API_KEY) {
    throw new AppError(503, 'AI_NOT_CONFIGURED', 'AI features are temporarily unavailable.');
  }
  // SDK-level retry (1) covers transient 429/5xx/network; our own timeout bounds total latency per attempt.
  client ??= new Anthropic({ apiKey: e.ANTHROPIC_API_KEY, timeout: e.AI_TIMEOUT_MS, maxRetries: 1 });
  return client;
}

export function modelFor(kind: 'lesson' | 'tutor'): string {
  const e = env();
  const model = kind === 'tutor' ? (e.ANTHROPIC_TUTOR_MODEL ?? e.ANTHROPIC_MODEL) : e.ANTHROPIC_MODEL;
  if (!model) throw new AppError(503, 'AI_NOT_CONFIGURED', 'AI features are temporarily unavailable.');
  return model;
}

/**
 * Translates any provider failure into a safe AppError. The original error (which may contain request ids or
 * provider messages) goes to Sentry only - never to the client.
 */
export function toSafeAiError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  Sentry.captureException(err, { tags: { area: 'ai' } });

  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return new AppError(504, 'AI_TIMEOUT', 'The AI took too long to respond. Please try again.');
  }
  if (err instanceof Anthropic.RateLimitError || err instanceof Anthropic.OverloadedError) {
    return new AppError(503, 'AI_BUSY', 'The AI service is busy right now. Please try again shortly.', undefined, {
      'Retry-After': '30',
    });
  }
  if (err instanceof Anthropic.APIError && typeof err.status === 'number' && err.status >= 500) {
    return new AppError(502, 'AI_PROVIDER_ERROR', 'The AI service is having trouble. Please try again later.');
  }
  // Auth/permission/bad-request errors are our configuration problem, not the student's.
  return new AppError(502, 'AI_PROVIDER_ERROR', 'The AI service is unavailable right now. Please try again later.');
}
