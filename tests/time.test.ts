import { describe, expect, it } from 'vitest';
import { addDays, dayWindow, isValidTimeZone, localDateString, startOfLocalDayUtc } from '@/lib/time';

describe('time zones', () => {
  it('uses the student local calendar day, not UTC', () => {
    // 23:30 UTC on Dec 3 is already Dec 4 in Lagos (UTC+1), but still Dec 3 in UTC and in New York.
    const instant = new Date('2026-12-03T23:30:00Z');
    expect(localDateString(instant, 'Africa/Lagos')).toBe('2026-12-04');
    expect(localDateString(instant, 'UTC')).toBe('2026-12-03');
    expect(localDateString(instant, 'America/New_York')).toBe('2026-12-03');
  });
  it('computes day boundaries (Lagos is UTC+1, no DST)', () => {
    expect(startOfLocalDayUtc('2026-12-04', 'Africa/Lagos').toISOString()).toBe('2026-12-03T23:00:00.000Z');
    const w = dayWindow(new Date('2026-12-04T10:00:00Z'), 'Africa/Lagos');
    expect(w.start.toISOString()).toBe('2026-12-03T23:00:00.000Z');
    expect(w.end.toISOString()).toBe('2026-12-04T23:00:00.000Z');
  });
  it('handles DST zones correctly', () => {
    // New York: EST (UTC-5) in December, EDT (UTC-4) in July.
    expect(startOfLocalDayUtc('2026-12-04', 'America/New_York').toISOString()).toBe('2026-12-04T05:00:00.000Z');
    expect(startOfLocalDayUtc('2026-07-04', 'America/New_York').toISOString()).toBe('2026-07-04T04:00:00.000Z');
  });
  it('addDays crosses month/year/leap boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('validates IANA zones', () => {
    expect(isValidTimeZone('Africa/Lagos')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});
