import { describe, expect, it } from 'vitest';
import { AppError } from '@/lib/errors';
import { normalizeLessonDraft } from '@/lib/ai/lessonSchema';

const long = 'Photosynthesis converts light energy into chemical energy stored in glucose. '.repeat(3);
const valid = () => ({
  title: 'Intro to Photosynthesis',
  content: {
    summary: 'How plants turn light into food.',
    explanation: long,
    examples: [{ title: 'Leaf', body: 'A maize leaf captures sunlight using chlorophyll.' }],
    keyPoints: ['Needs light', 'Needs CO2 and water', 'Makes glucose and oxygen'],
    quiz: [{ question: 'What gas is released?', options: ['Oxygen', 'Nitrogen', 'Helium', 'Argon'], correctIndex: 0, explanation: 'O2 is a by-product.' }],
  },
});

describe('normalizeLessonDraft', () => {
  it('accepts a valid draft', () => {
    expect(normalizeLessonDraft(valid()).content.quiz).toHaveLength(1);
  });
  it('sanitises HTML inside AI output', () => {
    const d = valid();
    d.content.summary = 'Overview <script>alert(1)</script> of the topic.';
    expect(normalizeLessonDraft(d).content.summary).toBe('Overview  of the topic.');
  });
  it('rejects malformed output with a safe AI_BAD_RESPONSE error', () => {
    for (const bad of [null, 'text', {}, { title: 'x', content: {} }]) {
      try {
        normalizeLessonDraft(bad);
        throw new Error('should have thrown');
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).code).toBe('AI_BAD_RESPONSE');
        expect((e as AppError).status).toBe(502);
      }
    }
  });
  it('drops quiz items with duplicate options and de-duplicates key points', () => {
    const d = valid();
    d.content.quiz.push({ question: 'Pick one', options: ['A', 'a', 'B', 'C'], correctIndex: 1, explanation: 'dup options' });
    d.content.keyPoints = ['Needs light', 'needs LIGHT', 'Makes glucose', 'Releases oxygen'];
    const out = normalizeLessonDraft(d);
    expect(out.content.quiz).toHaveLength(1);
    expect(out.content.keyPoints).toHaveLength(3);
  });
  it('rejects out-of-range correctIndex', () => {
    const d = valid();
    d.content.quiz[0]!.correctIndex = 9;
    expect(() => normalizeLessonDraft(d)).toThrow(AppError);
  });
});
