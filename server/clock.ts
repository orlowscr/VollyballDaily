/** The one place that decides which game day it is. */
export interface Clock { timezone: string; now(): number; day(ms?: number): string; nextReset(ms?: number): string }

export function createClock(timezone = 'America/New_York', now: () => number = Date.now): Clock {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const day = (ms = now()) => { const p = Object.fromEntries(fmt.formatToParts(ms).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}`; };
  let cached = { day: '', at: 0 };
  return { timezone, now, day, nextReset(ms = now()) {
    const today = day(ms);
    if (cached.day !== today || cached.at <= ms) { // search for the moment the date changes, so 23 and 25 hour days need no special case
      let lo = ms, hi = ms + 27 * 3600_000; while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (day(mid) > today) hi = mid; else lo = mid; }
      cached = { day: today, at: hi };
    }
    return new Date(cached.at).toISOString();
  } };
}
/** Calendar arithmetic on day keys. */
export const addDays = (day: string, n: number) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400_000).toISOString().slice(0, 10);
/** Monday of the week the day belongs to. */
export const weekStart = (day: string) => addDays(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7));
