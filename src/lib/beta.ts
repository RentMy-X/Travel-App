import "server-only";
import type { Answer, FormId } from "./betaForms";
import { fmtDay, iso, today } from "./dates";
import { sql } from "./db";
import { rider } from "./riders";
import { short } from "./tripSteps";
import type { Place } from "./types";

/**
 * The beta test: who plans a real trip, rides two days with the app and gives feedback by 28 February 2027 gets 6 months free
 * (Jesse, Dec 28). The app never follows a rider: it asks "Did you ride?" on the days of their plan. Testers are all riders who joined
 * and aren't admins. Admins see the three ticks and the answers of each tester, and nothing about their trips (db/0033_beta_test.sql).
 */
export const BETA = { from: "2026-12-28", end: "2027-02-28", lastOpens: "2027-02-15", days: 2, askFrom: 15 };
/** Somebody who rode on the last day can still say so in the week after it. */
const GRACE_END = "2027-03-07";

/** `offer`: can earn the 6 free months (Group 1 on the Admin page). The others only get the last questionnaire (Jesse, Dec 31). */
export type Tester = { id: number; name: string; offer: boolean; planned: boolean; ridden: number; opened: number; feedback: Partial<Record<FormId, Answer[]>> };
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

/** Null: the database has no beta test yet (db/0033_beta_test.sql). */
async function there<T>(work: () => Promise<T>): Promise<T | null> {
  try { return await work(); } catch (e) { if (["42P01", "42883"].includes((e as { code?: string }).code ?? "")) return null; throw e; }
}
const rows = () => there(async () => (await sql<{ x: Tester[] }[]>`select travel.beta_test(${BETA.end}::date) as x`)[0].x.map((t) => ({ ...t, id: Number(t.id), offer: t.offer !== false })));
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

/** `at`: from when the question shows, in milliseconds. */
export type OpenDay = { day: string; label: string | null; route: string; at: number };
/** Riding days of the rider's plans that they haven't answered for, the latest first. None once two days are done. */
export async function openDays(t: Tester): Promise<OpenDay[]> {
  if (!t.offer || t.ridden >= BETA.days) return [];
  const now = today(), list = await sql<{ day: string; trip_id: number; from_place: Place; to_place: Place }[]>`
    select l.day, l.trip_id, l.from_place, l.to_place from travel.legs l join travel.trips t on t.id = l.trip_id
    where l.rider_id = ${t.id} and l.mode in ('motorcycle', 'moto_support') and l.day between ${BETA.from} and ${now < BETA.end ? now : BETA.end}
      and not exists (select 1 from travel.trips n where n.rider_id = ${t.id} and coalesce(n.family_id, n.id) = coalesce(t.family_id, t.id) and n.version > t.version)
      and l.day >= (select min((f.created_at at time zone 'Africa/Johannesburg')::date) from travel.trips f where f.rider_id = ${t.id} and coalesce(f.family_id, f.id) = coalesce(t.family_id, t.id))
      and not exists (select 1 from travel.beta_days b where b.rider_id = ${t.id} and b.day = l.day and b.rode is not null)
    order by l.day desc, l.trip_id desc, l.seq`;
  const out = new Map<string, OpenDay & { trip: number }>();
  for (const l of list) {
    const day = iso(l.day), had = out.get(day);
    if (!had) out.set(day, { day, trip: l.trip_id, label: day === now ? null : fmtDay(day).replace(",", ""), route: `${short(l.from_place.name)} to ${short(l.to_place.name)}`, at: day === now ? Date.parse(`${day}T${BETA.askFrom}:00:00+02:00`) : 0 });
    else if (had.trip === l.trip_id) had.route = `${had.route.split(" to ")[0]} to ${short(l.to_place.name)}`;
  }
  return [...out.values()].map(({ day, label, route, at }) => ({ day, label, route, at }));
}
/** The days the rider answered for, to put a wrong tap right. */
export const answeredDays = async (t: Tester) =>
  (await sql<{ day: string; rode: boolean }[]>`select day, rode from travel.beta_days where rider_id = ${t.id} and rode is not null order by day`).map((d) => ({ day: iso(d.day), label: fmtDay(iso(d.day)).replace(",", ""), rode: d.rode }));

/** The rider's answer for one day. Null: that isn't a riding day of theirs, or not one that counts. */
export async function saveRide(day: string, rode: boolean): Promise<Tester | null> {
  const t = await myTest();
  if (!t || !/^\d{4}-\d\d-\d\d$/.test(day)) return null;
  const known = (await answeredDays(t)).some((d) => d.day === day) || (await openDays(t)).some((d) => d.day === day);
  if (!known) return null;
  await sql`insert into travel.beta_days (rider_id, day, rode) values (${t.id}, ${day}, ${rode}) on conflict (rider_id, day) do update set rode = excluded.rode`;
  return myTest();
}
/** Sent twice (a second tap): the first one stays. */
export async function saveFeedback(t: Tester, form: FormId, answers: Answer[]) {
  await sql`insert into travel.beta_feedback (rider_id, form, answers) values (${t.id}, ${form}, ${sql.json(answers)}) on conflict do nothing`;
}
/** A second sign beside the rider's answer: they had today's route open, or sent it to Beeline. Never in the way of the ride itself. */
export async function routeOpened(day: string) {
  const now = today();
  if (day !== now || now < BETA.from || now > BETA.end) return;
  try {
    const r = await rider();
    if (r.is_admin || !(await myTest())?.offer) return;
    await sql`insert into travel.beta_days (rider_id, day, opened) select ${r.id}, ${day}, true
      where (select count(*) from travel.beta_days where rider_id = ${r.id} and rode) < ${BETA.days}
      on conflict (rider_id, day) do update set opened = true where not beta_days.opened`;
  } catch (e) { if ((e as { code?: string }).code !== "42P01") console.error("Beta test: route not noted", e); }
}
