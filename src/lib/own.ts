import { sql } from "./db";
import { me } from "./riders";

/**
 * The first of two locks: before the app shows or changes anything it was given a number for, it asks here whether that is the
 * logged-in rider's own. (The second lock is in the database, see lib/db.ts.) Someone else's looks the same as something that
 * doesn't exist.
 */
type Owned = "trips" | "legs" | "stays" | "trip_items" | "trip_checks" | "vehicles" | "packing_items" | "clothing_rules" | "check_templates" | "skipped_stations";

export async function owns(table: Owned, ...ids: (number | string | null | undefined)[]): Promise<boolean> {
  const rider = await me();
  const want = [...new Set(ids.filter((i) => i != null).map(String))];
  if (!want.length) return true;
  if (want.some((i) => !/^\d{1,18}$/.test(i))) return false;
  const [r] = await sql<{ n: number }[]>`select count(*)::int as n from ${sql(`travel.${table}`)} where rider_id = ${rider} and id = any(${want}::bigint[])`;
  return r.n === want.length;
}
type OfTrip = "trips" | "legs" | "stays" | "trip_items" | "trip_checks";

/**
 * Like `owns`, for what the rider changes on a trip: also notes that the trip was worked on now, for "Recently edited" on My Trips
 * (Jesse, Dec 31). Not for what the app does by itself, such as planning a day again or fetching the weather: use `owns` there.
 */
export async function edits(table: OfTrip, ...ids: (number | string | null | undefined)[]): Promise<boolean> {
  if (!(await owns(table, ...ids))) return false;
  const id = ids.find((i) => i != null);
  if (id != null) await sql`insert into travel.settings (key, value)
    select 'edited:' || ${table === "trips" ? sql`id` : sql`trip_id`}, now()::text from ${sql(`travel.${table}`)} where id = ${String(id)}::bigint
    on conflict (rider_id, key) do update set value = excluded.value`;
  return true;
}
/** After deleting trips: when they were worked on goes too. */
export async function forgetEdits() {
  await sql`delete from travel.settings where rider_id = ${await me()} and key like 'edited:%' and not exists (select 1 from travel.trips t where t.id::text = substr(key, 8))`;
}
export const GONE = { error: "That no longer exists. Reload the page." };
