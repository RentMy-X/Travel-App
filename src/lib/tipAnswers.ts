import { sql } from "./db";
import { renameText } from "./names";
import { me } from "./riders";
import { DISPUTE, type AnswerTotals, type DisputeReason, type Tip } from "./tips";
import { KIND } from "./tipsDb";

type Seen = Pick<Tip, "id" | "lat" | "lon" | "place" | "type" | "fuel_status" | "note" | "spotted_at" | "has_photo">;
const tidy = <T extends { id: number; lat: number; lon: number; place: string | null; spotted_at: Date }>(t: T) => ({ ...t, id: Number(t.id), place: t.place && renameText(t.place, [t]), spotted_at: t.spotted_at.toISOString() });

/** How many riders agree with each tip, of all who answered (Jesse, Dec 30). Numbers only: who said what is for admins. */
export async function answerTotals(): Promise<Map<number, AnswerTotals>> {
  const rows = await sql<{ tip_id: string; agree: number; total: number }[]>`select tip_id, agree, total from travel.tip_answer_totals()`;
  return new Map(rows.map((r) => [Number(r.tip_id), { agree: r.agree, total: r.total }]));
}

/** One tip to look at: the rider's own, or an approved one of somebody else, with the rider's answer to it. */
export async function openedTip(id: number): Promise<(Seen & { mine: boolean; answer: { agrees: boolean; reason: DisputeReason | null; note: string } | null }) | null> {
  if (!Number.isSafeInteger(id)) return null;
  const rider = await me();
  const [t] = await sql<(Omit<Seen, "spotted_at"> & { spotted_at: Date; mine: boolean })[]>`
    select t.id, lat, lon, place, ${KIND()}, fuel_status, note, spotted_at, exists (select 1 from travel.tip_photos p where p.tip_id = t.id) as has_photo, t.rider_id is not distinct from ${rider} as mine
    from travel.tips t where t.id = ${id} and t.type is not null and (t.rider_id = ${rider} or t.status = 'approved')`;
  if (!t) return null;
  const [answer] = await sql<{ agrees: boolean; reason: DisputeReason | null; note: string }[]>`select agrees, reason, note from travel.tip_answers where tip_id = ${id} and rider_id = ${rider}`;
  return { ...tidy(t), answer: answer ?? null };
}

/** For admins: shared tips that a rider disputes and no admin has looked at yet. `seen`: the newest dispute on the screen. */
export async function disputedTips() {
  const tips = await sql<(Omit<Seen, "spotted_at"> & { spotted_at: Date; rider_id: string | null; seen: string; disputes: { rider_id: number; reason: DisputeReason; note: string; at: string }[] })[]>`
    select t.id, t.rider_id, lat, lon, place, ${KIND()}, fuel_status, t.note, spotted_at, exists (select 1 from travel.tip_photos p where p.tip_id = t.id) as has_photo, d.seen, d.disputes
    from travel.tips t join (select tip_id, max(answered_at)::text as seen, json_agg(json_build_object('rider_id', rider_id, 'reason', reason, 'note', note, 'at', answered_at) order by answered_at) as disputes
      from travel.tip_answers where not agrees and settled_at is null group by tip_id) d on d.tip_id = t.id
    where t.status = 'approved' order by d.seen, t.id`;
  return tips.map(tidy);
}
export const reasonText = (r: DisputeReason) => DISPUTE.find((d) => d.reason === r)!.label;
