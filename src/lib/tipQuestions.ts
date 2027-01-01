import { sql } from "./db";
import { fmtDay } from "./dates";
import { renameText } from "./names";
import { me } from "./riders";
import { tipDay, tipTime, tipTitle, type Tip } from "./tips";
import { KIND } from "./tipsDb";

/** One message about a tip that waits for the check (Jesse, Jan 1 2027): a question of an admin, or the rider's answer. Kept for good. */
export type TipMessage = { id: number; admin: boolean; author: string; text: string; when: string };
type Row = { id: string; tip_id: string; rider_id: string; about: string; from_admin: boolean; author: string; body: string; sent_at: Date };

/** The live database may not have the table yet (db/0041): then nobody can ask, and the rest works. */
const ready = async <T>(work: () => Promise<T>): Promise<T | null> => {
  try { return await work(); } catch (e) { if ((e as { code?: string }).code === "42P01") return null; throw e; }
};
const message = (r: Row): TipMessage => {
  const t = { spotted_at: r.sent_at.toISOString() };
  return { id: Number(r.id), admin: r.from_admin, author: r.author, text: r.body, when: `${fmtDay(tipDay(t), { day: "numeric", month: "short", year: "numeric" })}, ${tipTime(t)}` };
};
/** The rider still has to answer. */
export const unanswered = (talk?: TipMessage[]) => !!talk?.length && talk[talk.length - 1].admin;
/** A tip's kind and place, as the record of a message keeps them. */
export const tipAbout = (t: Pick<Tip, "type" | "fuel_status" | "place">) => [tipTitle(t), t.place?.split(",").slice(0, 2).join(",")].filter(Boolean).join(", ").slice(0, 300);

/** For admins: what was asked and answered about the tips that wait for the check. Null: asking isn't possible yet. */
export async function openTalks(): Promise<Map<number, TipMessage[]> | null> {
  const rows = await ready(async () => await sql<Row[]>`select m.* from travel.tip_messages m join travel.tips t on t.id = m.tip_id where t.status = 'new' and t.type is not null order by m.id`);
  if (!rows) return null;
  const out = new Map<number, TipMessage[]>();
  for (const r of rows) out.set(Number(r.tip_id), [...(out.get(Number(r.tip_id)) ?? []), message(r)]);
  return out;
}

export type Talk = { key: string; about: string; rider: number; status: Tip["status"] | "deleted"; messages: TipMessage[] };
/** For admins: every conversation there was, also about tips that are approved, declined or deleted. The newest first. */
export async function allTalks(): Promise<Talk[]> {
  const rows = await ready(async () => await sql<(Row & { status: Tip["status"] | null })[]>`select m.*, t.status from travel.tip_messages m left join travel.tips t on t.id = m.tip_id order by m.id desc`);
  const out = new Map<string, Talk>();
  for (const r of rows ?? []) {
    const key = r.tip_id;
    const talk = out.get(key) ?? { key, about: r.about, rider: Number(r.rider_id), status: r.status ?? "deleted", messages: [] };
    talk.messages.unshift(message(r));
    out.set(key, talk);
  }
  return [...out.values()];
}

type Mine = Omit<Tip, "spotted_at" | "mine"> & { spotted_at: Date };
const tidy = (t: Mine): Tip => ({ ...t, id: Number(t.id), place: t.place && renameText(t.place, [t]), spotted_at: t.spotted_at.toISOString(), mine: true });
const FIELDS = () => sql`t.id, client_id, lat, lon, ${KIND()}, accuracy_m, source, place, fuel_status, note, spotted_at, t.status, exists (select 1 from travel.tip_photos p where p.tip_id = t.id) as has_photo`;

/** The rider's own tips that an admin asked about and that still need an answer, the oldest first. */
export async function myQuestions(): Promise<Tip[]> {
  const rows = await ready(async () => await sql<Mine[]>`select ${FIELDS()} from travel.tips t where t.rider_id = ${await me()} and t.status = 'new' and t.type is not null
    and (select m.from_admin from travel.tip_messages m where m.tip_id = t.id order by m.id desc limit 1) order by t.id`);
  return (rows ?? []).map(tidy);
}
/** One tip of the rider with everything that was asked and answered about it. */
export async function myTalk(id: number): Promise<{ tip: Tip; messages: TipMessage[] } | null> {
  if (!Number.isSafeInteger(id)) return null;
  const rider = await me();
  return ready(async () => {
    const [t] = await sql<Mine[]>`select ${FIELDS()} from travel.tips t where t.id = ${id} and t.rider_id = ${rider} and t.type is not null`;
    const rows = t ? await sql<Row[]>`select * from travel.tip_messages where tip_id = ${id} and rider_id = ${rider} order by id` : [];
    return rows.length ? { tip: tidy(t), messages: rows.map(message) } : null;
  });
}
