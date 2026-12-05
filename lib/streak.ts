import { addDays } from './time';

export interface StreakResult {
  current: number;
  longest: number;
  lastStudyDate: string | null;
  studiedToday: boolean;
}

/**
 * Pure streak calculation from persisted study dates (local 'YYYY-MM-DD' strings) - no cron involved.
 *
 *  - Consecutive local days form a run.
 *  - The current streak is the run ending at the last study date, but only while it is still alive:
 *    last study date is today (preserved/incremented) or yesterday (not yet broken; today still to study).
 *  - Missing a full calendar day (last study date before yesterday) resets the current streak to 0.
 *  - `longest` never decreases below `previousLongest`.
 */
export function computeStreak(studyDates: string[], today: string, previousLongest = 0): StreakResult {
  const days = Array.from(new Set(studyDates)).sort();
  if (days.length === 0) return { current: 0, longest: previousLongest, lastStudyDate: null, studiedToday: false };

  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    run = days[i] === addDays(days[i - 1]!, 1) ? run + 1 : 1;
    if (run > longest) longest = run;
  }

  const last = days[days.length - 1]!;
  let current = 0;
  if (last >= addDays(today, -1)) {
    current = 1;
    for (let i = days.length - 1; i > 0 && days[i - 1] === addDays(days[i]!, -1); i--) current++;
  }
  return { current, longest: Math.max(longest, previousLongest, current), lastStudyDate: last, studiedToday: last === today };
}
