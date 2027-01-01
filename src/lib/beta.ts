import "server-only";
import type { Answer, FormId } from "./betaForms";
import { addDays, fmtDay, iso, today } from "./dates";
import { sql } from "./db";
import { rider } from "./riders";
import { short } from "./tripSteps";
import type { Place } from "./types";

/**
 * The beta test: who plans a real trip, rides two days with the app and gives feedback by 28 February 2027 gets 6 months free
 * (Jesse, Dec 28). A riding day only counts with feedback on that day, and an admin can take it off the count (Jesse, Jan 1). The app never follows a rider: it asks "Did you ride?" on the days of their plan. Testers are all riders who joined
 * and aren't admins. Admins see the three ticks and the answers of each tester, and nothing about their trips (db/0042_ride_feedback.sql).
 */
export const BETA = { from: "2026-12-28", end: "2027-02-28", lastOpens: "2027-02-15", days: 2, askFrom: 15 };
/** Somebody who rode on the last day can still say so in the week after it. */
const GRACE_END = "2027-03-07";
/** Feedback on a riding day: until 3 days after it. `extra`: the last day for the days from before this rule. `again`: days for better feedback after an admin took a day off the count. `since`: who joined before this moment is told about the rule once. */
const RIDE = { days: 3, extra: "2027-01-10", again: 7, since: "2027-01-02T00:00:00+02:00" };

/** `offer`: can earn the 6 free months (Group 1 on the Admin page). The others only get the last questionnaire (Jesse, Dec 31). */
export type Tester = { id: number; name: string; offer: boolean; joined: string; planned: boolean; said: SaidDay[]; ridden: number; feedback: Partial<Record<FormId, Answer[]>> };
/** A day the rider answered "Did you ride?" for. `off`: why an admin took it off the count, on the day `offOn`. */
export type SaidDay = { day: string; rode: boolean; opened: boolean; gpx: boolean; answers: Answer[] | null; off: string | null; offOn: string | null };
export const counts = (d: SaidDay) => d.rode && !!d.answers && !d.off;
/** The last day for feedback on a riding day. */
export const until = (day: string, offOn?: string | null) => offOn ? [addDays(offOn, RIDE.again), GRACE_END].sort()[0] : [addDays(day, RIDE.days), RIDE.extra].sort()[1];
/** Days the rider rode that don't count yet, and still can: the one that closes first on top. None once two days count. */
export const waiting = (t: Tester) => !t.offer || t.ridden >= BETA.days ? [] : t.said.filter((d) => d.rode && !counts(d) && until(d.day, d.offOn) >= today()).sort((a, b) => until(a.day, a.offOn).localeCompare(until(b.day, b.offOn)) || a.day.localeCompare(b.day));
export const dayName = (day: string) => fmtDay(day).replace(",", "");
/** The three ticks: trip planned, two days ridden, feedback given. Only the last questionnaire counts for the third. */
export const ticks = (t: Tester): [boolean, boolean, boolean] => [t.planned, t.ridden >= BETA.days, !!t.feedback.last];
export const finished = (t: Tester) => t.offer && ticks(t).every(Boolean);
/** How far testers are together, in percent (Jesse, Dec 30): three steps each, and one of the two riding days is half a step. 100 only when everybody has finished. */
export function progress(list: Tester[]): number {
  const steps = list.reduce((n, t) => n + Number(t.planned) + Math.min(t.ridden, BETA.days) / BETA.days + Number(!!t.feedback.last), 0);
  return !list.length ? 0 : list.every(finished) ? 100 : Math.min(99, Math.round((steps / list.length / 3) * 100));
}
/** How many testers are at each stage. Each counts once, by the steps done in order, so that the numbers add up to all testers. */
export const stages = (list: Tester[]): [string, number][] =>
  ["No trip planned yet", "Trip planned", "Two days ridden", "Finished, feedback given"].map((name, i) => [name, list.filter((t) => { const n = ticks(t).indexOf(false); return (n < 0 ? 3 : n) === i; }).length]);

/** Null: the database doesn't have the beta test as it is now (db/0042_ride_feedback.sql). */
async function there<T>(work: () => Promise<T>): Promise<T | null> {
  try { return await work(); } catch (e) { if (["42P01", "42883", "42703"].includes((e as { code?: string }).code ?? "")) return null; throw e; }
}
const rows = () => there(async () => (await sql<{ x: Omit<Tester, "ridden">[] }[]>`select travel.beta_progress(${BETA.end}::date) as x`)[0].x.map((t) => ({ ...t, id: Number(t.id), ridden: t.said.filter(counts).length })));
/** Everybody in the test, for an admin. */
export const testers = async (): Promise<Tester[] | null> => ((await rider()).is_admin ? rows() : null);
/** How far the rider who is logged in is, or null: an admin, or the test is over. */
export async function myTest(): Promise<Tester | null> {
  const r = await rider();
  if (r.is_admin || today() > GRACE_END) return null;
  return (await rows())?.find((t) => t.id === r.id) ?? null;
}

/** The questionnaire that waits for this rider. Once the last one is open, the first is no longer asked. */
export function openForm(t: Tester): FormId | null {
  const now = today();
  if (now > BETA.end || t.feedback.last) return null;
  if (now >= BETA.lastOpens) return "last";
  return t.offer && t.ridden >= BETA.days && !t.feedback.first ? "first" : null;
}

/** Riding days of the rider's plans from `from` to `to`, the latest first, with the way they go. */
async function planned(t: Tester, from: string, to: string) {
  const list = await sql<{ day: string; trip_id: number; from_place: Place; to_place: Place }[]>`
    select l.day, l.trip_id, l.from_place, l.to_place from travel.legs l join travel.trips t on t.id = l.trip_id
    where l.rider_id = ${t.id} and l.mode in ('motorcycle', 'moto_support') and l.day between ${from} and ${to}
      and not exists (select 1 from travel.trips n where n.rider_id = ${t.id} and coalesce(n.family_id, n.id) = coalesce(t.family_id, t.id) and n.version > t.version)
      and l.day >= (select min((f.created_at at time zone 'Africa/Johannesburg')::date) from travel.trips f where f.rider_id = ${t.id} and coalesce(f.family_id, f.id) = coalesce(t.family_id, t.id))
    order by l.day desc, l.trip_id desc, l.seq`;
  const out = new Map<string, { day: string; trip: number; route: string }>();
  for (const l of list) {
    const day = iso(l.day), had = out.get(day);
    if (!had) out.set(day, { day, trip: l.trip_id, route: `${short(l.from_place.name)} to ${short(l.to_place.name)}` });
    else if (had.trip === l.trip_id) had.route = `${had.route.split(" to ")[0]} to ${short(l.to_place.name)}`;
  }
  return [...out.values()];
}
/** The way of one day, when its trip is still there. */
export const routeOn = async (t: Tester, day: string) => (await planned(t, day, day))[0]?.route;

/** `at`: from when the question shows, in milliseconds. */
export type OpenDay = { day: string; label: string | null; route: string; at: number };
/** Riding days of the rider's plans that they haven't answered for and that can still count, the latest first. None once two days count. */
export async function openDays(t: Tester): Promise<OpenDay[]> {
  if (!t.offer || t.ridden >= BETA.days) return [];
  const now = today();
  return (await planned(t, BETA.from, now < BETA.end ? now : BETA.end)).filter((d) => until(d.day) >= now && !t.said.some((s) => s.day === d.day))
    .map(({ day, route }) => ({ day, label: day === now ? null : dayName(day), route, at: day === now ? Date.parse(`${day}T${BETA.askFrom}:00:00+02:00`) : 0 }));
}

/** The rider's answer for one day. A Yes counts once the feedback is in. Null: that isn't a riding day of theirs, or it's too late. */
export async function saveRide(day: string, rode: boolean): Promise<Tester | null> {
  const t = await myTest();
  if (!t || !/^\d{4}-\d\d-\d\d$/.test(day)) return null;
  const said = t.said.find((d) => d.day === day);
  if (said ? rode && !said.answers && until(day, said.offOn) < today() : !(await openDays(t)).some((d) => d.day === day)) return null;
  await sql`insert into travel.beta_days (rider_id, day, rode) values (${t.id}, ${day}, ${rode}) on conflict (rider_id, day) do update set rode = excluded.rode`;
  return myTest();
}
/** The feedback that makes a riding day count. Only for a day that waits for it, so a second tap changes nothing. */
export async function saveRideFeedback(t: Tester, day: string, answers: Answer[]) {
  await sql`update travel.beta_days set answers = ${sql.json(answers)}, sent_at = now(), off_reason = null, off_at = null
    where rider_id = ${t.id} and day = ${day} and rode and (answers is null or off_reason is not null)`;
}
/** An admin takes a day off the count, or (no reason) puts it back. False: no such day. */
export async function dayOff(who: number, day: string, reason: string): Promise<boolean> {
  if (!(await rider()).is_admin || !/^\d{4}-\d\d-\d\d$/.test(day)) return false;
  return (await sql<{ ok: boolean }[]>`select travel.beta_day_off(${who}, ${day}, ${reason}) as ok`)[0].ok;
}

/** The one-time notice about the rule, for who joined before it: until they close it. */
const SEEN = "ride_rule_seen";
export async function ruleIsNew(t: Tester): Promise<boolean> {
  if (!t.offer || t.ridden >= BETA.days || today() > BETA.end || Date.parse(t.joined) >= Date.parse(RIDE.since)) return false;
  return !(await sql`select 1 from travel.settings where rider_id = ${t.id} and key = ${SEEN}`).length;
}
export const ruleSeen = async () => { await sql`insert into travel.settings (key, value) values (${SEEN}, 'yes') on conflict do nothing`; };

/** Sent twice (a second tap): the first one stays. */
export async function saveFeedback(t: Tester, form: FormId, answers: Answer[]) {
  await sql`insert into travel.beta_feedback (rider_id, form, answers) values (${t.id}, ${form}, ${sql.json(answers)}) on conflict do nothing`;
}
/** A second sign beside the rider's answer: they had today's route open. Never in the way of the ride itself. */
export async function routeOpened(day: string) {
  if (day === today()) await note(day, "opened");
}
/** The rider saved a day's route as a file, maybe the evening before: then the feedback on that day also asks about the file. */
export const gpxSaved = (day: string) => note(day, "gpx");
async function note(day: string, what: "opened" | "gpx") {
  if (today() < BETA.from || day < BETA.from || day > BETA.end) return;
  try {
    const t = await myTest();
    if (!t?.offer || t.ridden >= BETA.days) return;
    await sql`insert into travel.beta_days (rider_id, day, ${sql(what)}) values (${t.id}, ${day}, true) on conflict (rider_id, day) do update set ${sql(what)} = true where not beta_days.${sql(what)}`;
  } catch (e) { if (!["42P01", "42703"].includes((e as { code?: string }).code ?? "")) console.error("Beta test: route not noted", e); }
}
