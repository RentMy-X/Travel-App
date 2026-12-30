import { addDays, daysBetween, eachDay, fmtDay, MONTHS } from "./dates";

/** The first day with logins, so the first day of which the app knows who opened it. */
export const FIRST_DAY = "2026-12-26";
/** One bar and one point of the graphs on /admin/active. `active` and `riders` are null before FIRST_DAY; for a month they are averages per day. */
export type Slot = { key: string; tick: string; title: string; active: number | null; riders: number | null; pct: number | null };
/** What the database gives: per day how many riders opened the app, and how many joined. `saved`: days whose totals are kept for good (db/0036), which don't change when a rider leaves. */
export type Counts = { active: Record<string, number>; joined: Record<string, number>; saved?: Record<string, { active: number; riders: number }> };
export type ActiveStats = { days: Slot[]; months: Slot[]; today: number };

const percent = (a: number, r: number) => (r ? Math.round((a / r) * 100) : null);
const one = (x: number) => Math.round(x * 10) / 10;

/** Active riders up to and including yesterday, the last full day (Jesse, Dec 30): the last 30 days, and the last 12 months as an average per day. */
export function activeStats(c: Counts, now: string): ActiveStats {
  const last = addDays(now, -1), joined = Object.entries(c.joined);
  const on = (d: string) => c.saved?.[d] ?? ({ active: c.active[d] ?? 0, riders: joined.reduce((n, [day, x]) => (day <= d ? n + x : n), 0) });
  const days = eachDay(addDays(last, -29), last).map((d): Slot => {
    const x = d < FIRST_DAY ? null : on(d);
    return { key: d, tick: fmtDay(d, { day: "numeric", month: "short" }), title: d === last ? "yesterday" : `on ${fmtDay(d)}`, active: x?.active ?? null, riders: x?.riders ?? null, pct: x && percent(x.active, x.riders) };
  });
  const [y, m] = last.split("-").map(Number);
  const months = Array.from({ length: 12 }, (_, i): Slot => {
    const at = y * 12 + m - 1 - (11 - i), year = Math.floor(at / 12), name = MONTHS[at % 12], key = `${year}-${String((at % 12) + 1).padStart(2, "0")}`;
    const end = addDays(`${at % 12 === 11 ? year + 1 : year}-${String(((at + 1) % 12) + 1).padStart(2, "0")}-01`, -1);
    const from = `${key}-01` < FIRST_DAY ? FIRST_DAY : `${key}-01`, to = end > last ? last : end;
    const all = from > to ? [] : eachDay(from, to).map(on), a = all.reduce((n, x) => n + x.active, 0), r = all.reduce((n, x) => n + x.riders, 0);
    return { key, tick: name.slice(0, 3), title: `per day in ${name}`, active: all.length ? one(a / all.length) : null, riders: all.length ? one(r / all.length) : null, pct: all.length ? percent(a, r) : null };
  });
  return { days, months, today: c.active[now] ?? 0 };
}

/** The lines of the graph: at most four, in whole riders. */
export function ticksFor(max: number): number[] {
  let step = 1;
  for (let i = 0; step * 3 < max; i++) step = [1, 2, 5][i % 3] * 10 ** Math.floor(i / 3);
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
}
export const firstDayNeeded = (now: string) => addDays(now, -Math.min(400, daysBetween(FIRST_DAY, now) + 1));
