/** Calendar days are handled as 'YYYY-MM-DD' strings in a given IANA time zone. */

export const APP_TIMEZONE = 'Africa/Lagos'; // fixed zone for product-wide quotas (cannot be gamed by changing profile tz)

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function localDateString(date: Date, tz: string): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function dateFromYmd(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000Z`);
}

export function ymdFromDbDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(ymd: string, n: number): string {
  const d = dateFromYmd(ymd);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function tzOffsetMs(date: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** The UTC instant at which local calendar day `ymd` begins in `tz`. */
export function startOfLocalDayUtc(ymd: string, tz: string): Date {
  const guess = dateFromYmd(ymd).getTime();
  const first = guess - tzOffsetMs(new Date(guess), tz);
  return new Date(guess - tzOffsetMs(new Date(first), tz));
}

/** [start, end) of the local day containing `now`. `end` is the next reset time. */
export function dayWindow(now: Date, tz: string): { ymd: string; start: Date; end: Date } {
  const ymd = localDateString(now, tz);
  return { ymd, start: startOfLocalDayUtc(ymd, tz), end: startOfLocalDayUtc(addDays(ymd, 1), tz) };
}
