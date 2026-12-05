import { describe, expect, it } from 'vitest';
import { computeStreak } from '@/lib/streak';

const T = '2026-12-04';

describe('computeStreak', () => {
  it('is zero with no study history (keeps previous longest)', () => {
    expect(computeStreak([], T, 7)).toEqual({ current: 0, longest: 7, lastStudyDate: null, studiedToday: false });
  });
  it('studying today starts a streak of 1', () => {
    expect(computeStreak([T], T)).toMatchObject({ current: 1, longest: 1, lastStudyDate: T, studiedToday: true });
  });
  it('consecutive days increment; multiple lessons on one day do not double count', () => {
    const r = computeStreak(['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-04'], T);
    expect(r).toMatchObject({ current: 3, longest: 3, studiedToday: true });
  });
  it('studied yesterday but not yet today: streak is preserved (not yet broken)', () => {
    expect(computeStreak(['2026-12-02', '2026-12-03'], T)).toMatchObject({ current: 2, studiedToday: false });
  });
  it('missing a full calendar day resets the current streak but keeps the longest', () => {
    const r = computeStreak(['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-12-02'], T);
    expect(r).toMatchObject({ current: 0, longest: 4, lastStudyDate: '2026-12-02' });
  });
  it('a gap in the middle restarts the run', () => {
    expect(computeStreak(['2026-12-01', '2026-12-03', '2026-12-04'], T)).toMatchObject({ current: 2, longest: 2 });
  });
  it('never lowers a previously stored longest streak', () => {
    expect(computeStreak([T], T, 30).longest).toBe(30);
  });
  it('handles month and year boundaries', () => {
    expect(computeStreak(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01')).toMatchObject({ current: 3 });
  });
  it('is order-independent', () => {
    expect(computeStreak(['2026-12-04', '2026-12-02', '2026-12-03'], T).current).toBe(3);
  });
});
