/** Date helpers working on YYYY-MM-DD strings (no time zones involved). */
export function addDays(d: string, n: number): string {
  const t = new Date(d + "T00:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}
export function eachDay(a: string, b: string): string[] {
  const out: string[] = [];
  for (let d = a; d <= b; d = addDays(d, 1)) out.push(d);
  return out;
}
/**
 * Trips without dates (Jesse, Dec 25) run on placeholder days, so everything that counts days works as usual.
 * The real dates come later (Trip Settings > Dates). Such days are never shown as dates: the formatters below leave them out.
 */
export const UNDATED_START = "2100-01-01";
export const isUndated = (d: string) => d >= "2099-01-01";
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** Days with no travel between two travel days (exclusive). */
export function restDays(day: string, nextDay: string | undefined): string[] {
  if (!nextDay || daysBetween(day, nextDay) < 2) return [];
  return eachDay(addDays(day, 1), addDays(nextDay, -1));
}
/** Today in South Africa (UTC+2), good enough for "how far ahead" checks. */
export function today(): string {
  return new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 10);
}
export function fmtDay(d: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }): string {
  if (isUndated(d)) return "";
  return new Date(d + "T12:00:00Z").toLocaleDateString("en-ZA", { ...opts, timeZone: "UTC" }).replace(/\b0(\d)\b/, "$1"); // 8 Apr, not 08 Apr
}
/** "Day 3 · Tue, 29 Dec", counted from the trip's first day. */
export function tripDay(start: string, d: string): string {
  const n = `Day ${daysBetween(start, d) + 1}`;
  return isUndated(d) ? n : `${n} · ${fmtDay(d)}`;
}
export function fmtRange(a: string, b: string): string {
  if (isUndated(a)) return "No dates yet";
  if (a === b) return fmtDay(a, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  return `${fmtDay(a, { day: "numeric", month: "short" })} – ${fmtDay(b, { day: "numeric", month: "short", year: "numeric" })}`;
}
/** Dates come back from postgres as Date objects; normalise to YYYY-MM-DD. */
export function iso(d: string | Date): string {
  if (typeof d === "string") return d.slice(0, 10);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}
/** "30 Mar – 08 Apr 2027 (10 days)": first and last day both counted (Jesse, Dec 22). */
/** `choosing`: the app still chooses the towns, so the number of days is not known yet (Jesse, Dec 26). */
export function fmtRangeDays(a: string, b: string, choosing = false): string {
  if (choosing) return isUndated(a) ? "No dates yet" : fmtRange(a, b);
  const n = daysBetween(a, b) + 1;
  if (isUndated(a)) return `${n} day${n === 1 ? "" : "s"}, no dates yet`;
  return `${fmtRange(a, b)} (${n} day${n === 1 ? "" : "s"})`;
}
