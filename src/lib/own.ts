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
export const GONE = { error: "That no longer exists. Reload the page." };
