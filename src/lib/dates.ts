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
  return new Date(d + "T12:00:00Z").toLocaleDateString("en-ZA", { ...opts, timeZone: "UTC" }).replace(/\b0(\d)\b/, "$1"); // 8 Apr, not 08 Apr
}
/** "Day 3 · Tue, 29 Dec", counted from the trip's first day. */
export function tripDay(start: string, d: string): string {
  return `Day ${daysBetween(start, d) + 1} · ${fmtDay(d)}`;
}
export function fmtRange(a: string, b: string): string {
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
export function fmtRangeDays(a: string, b: string): string {
  const n = daysBetween(a, b) + 1;
  return `${fmtRange(a, b)} (${n} day${n === 1 ? "" : "s"})`;
}
