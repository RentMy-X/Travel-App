import { addDays, daysBetween, eachDay, fmtDay, MONTHS } from "./dates";

/** The first day with logins, so the first day of which the app knows who opened it. */
export const FIRST_DAY = "2026-12-26";
/** One bar and one point of the graphs on /admin/active. `active` and `riders` are null before FIRST_DAY; for a month they are averages per day, in whole riders (Jesse, Dec 31). `fresh`: riders who joined that day and are left out. */
export type Slot = { key: string; tick: string; title: string; active: number | null; riders: number | null; pct: number | null; fresh: number };
/** What the database gives: per day how many riders opened the app, and how many joined. `saved`: days whose totals are kept for good (db/0036), which don't change when a rider leaves. */
export type Counts = { active: Record<string, number>; joined: Record<string, number>; saved?: Record<string, { active: number; riders: number }> };
/** One choice in the drop-down list (Jesse, Dec 31). `average`: per day over the whole period; null when the choice is one day, the last slot. */
export type Period = { name: string; slots: Slot[]; average: Slot | null };

const percent = (a: number, r: number) => (r ? Math.round((a / r) * 100) : null);

/**
 * Active riders (Jesse, Dec 30 and 31): yesterday (the last full day) or today so far, each with the 30 days up to it, and per day over 7 days, 30 days and 12 months.
 * Riders count from their second day, both as active and in "all riders", because everyone who joins is active that day. `firstDay`: count their first day too.
 */
export function activeStats(c: Counts, now: string, firstDay = false): Period[] {
  const last = addDays(now, -1), joined = Object.entries(c.joined);
  const total = (d: string) => c.saved?.[d] ?? { active: c.active[d] ?? 0, riders: joined.reduce((n, [day, x]) => (day <= d ? n + x : n), 0) };
  // Who joined that day. A rider who has left since is no longer in `joined`, but still in the saved totals: all riders then went up by more.
  const freshOn = (d: string) => {
    const s = c.saved?.[d], before = d === FIRST_DAY ? 0 : c.saved?.[addDays(d, -1)]?.riders, n = Math.max(c.joined[d] ?? 0, s && before != null ? s.riders - before : 0);
    return s ? Math.min(n, s.active, s.riders) : n;
  };
  const on = (d: string) => { const x = total(d), fresh = firstDay ? 0 : freshOn(d); return { active: Math.max(0, x.active - fresh), riders: Math.max(0, x.riders - fresh), fresh }; };
  const daysTo = (end: string, n: number) => eachDay(addDays(end, 1 - n), end).map((d): Slot => {
    const x = d < FIRST_DAY ? null : on(d);
    return { key: d, tick: fmtDay(d, { day: "numeric", month: "short" }), title: d === now ? "today so far" : d === last ? "yesterday" : `on ${fmtDay(d)}`, active: x?.active ?? null, riders: x?.riders ?? null, pct: x && percent(x.active, x.riders), fresh: x?.fresh ?? 0 };
  });
  const average = (from: string, to: string, name: { key: string; tick: string; title: string }): Slot => {
    const start = from < FIRST_DAY ? FIRST_DAY : from, all = start > to ? [] : eachDay(start, to).map(on), a = all.reduce((n, x) => n + x.active, 0), r = all.reduce((n, x) => n + x.riders, 0);
    return { ...name, active: all.length ? Math.round(a / all.length) : null, riders: all.length ? Math.round(r / all.length) : null, pct: all.length ? percent(a, r) : null, fresh: 0 };
  };
  const [y, m] = last.split("-").map(Number), first = (at: number) => `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}-01`, at = y * 12 + m - 1;
  const months = Array.from({ length: 12 }, (_, i) => {
    const from = first(at - 11 + i), end = addDays(first(at - 10 + i), -1), name = MONTHS[(at - 11 + i) % 12];
    return average(from, end > last ? last : end, { key: from.slice(0, 7), tick: name.slice(0, 3), title: `per day in ${name}` });
  });
  const over = (from: string) => average(from, last, { key: "", tick: "", title: "per day, on average" });
  return [
    { name: "Yesterday", slots: daysTo(last, 30), average: null },
    { name: "Today", slots: daysTo(now, 30), average: null },
    { name: "Last 7 days", slots: daysTo(last, 7), average: over(addDays(last, -6)) },
    { name: "Last 30 days", slots: daysTo(last, 30), average: over(addDays(last, -29)) },
    { name: "Last 12 months", slots: months, average: over(first(at - 11)) },
  ];
}
/** The choice the screen opens on, and the one for the row on the Admin page: today (Jesse, Jan 1). */
export const OPENS_ON = 1;
export const soFar = (c: Counts, now: string) => activeStats(c, now)[OPENS_ON].slots[29];

/** The lines of the graph: at most four, in whole riders. */
export function ticksFor(max: number): number[] {
  let step = 1;
  for (let i = 0; step * 3 < max; i++) step = [1, 2, 5][i % 3] * 10 ** Math.floor(i / 3);
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
}
export const firstDayNeeded = (now: string) => addDays(now, -Math.min(400, daysBetween(FIRST_DAY, now) + 1));
