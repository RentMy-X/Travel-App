import { sql } from "@/lib/db";
import { renameText } from "@/lib/names";
import { rider } from "@/lib/riders";
import ThanksCard from "./ThanksCard";

/**
 * Thanks a rider for what an admin approved since the last time (Jesse, Dec 30): one box for all of it, until they tap it away. Also for
 * tips from before this was here, once. An admin's own tips approve themselves (no approved_by), so they get no thanks.
 */
export default async function ThanksBox() {
  const me = await rider();
  const tips = await sql<{ id: string; place: string | null; lat: number; lon: number }[]>`
    select id, place, lat, lon from travel.tips where rider_id = ${me.id} and status = 'approved' and approved_by is not null and thanked_at is null and type is not null order by id`;
  const roads = await sql<{ id: string; place: string; line: [number, number][] }[]>`
    select id, place, line from travel.road_fixes where rider_id = ${me.id} and status = 'approved' and approved_by is not null and thanked_at is null order by id`;
  const n = tips.length + roads.length;
  if (!n) return null;
  const [t] = tips, [r] = roads;
  const near = t?.place && renameText(t.place.split(",")[0].replace(/^near /i, ""), [t]);
  const ends = r && [...new Set(renameText(r.place, r.line.map(([lat, lon]) => ({ lat, lon }))).split(" to "))];
  const text = n > 1 ? `${n} of your tips were approved, and other riders can now see them.`
    : t ? `Your tip${near ? ` about ${near}` : ""} was approved, and other riders can now see it.`
    : `Your tip about the road ${ends.length > 1 ? `from ${ends[0]} to ${ends[1]}` : `at ${ends[0]}`} was approved, and it now helps other riders.`;
  return <ThanksCard title={`Thank you, ${me.name.trim().split(/\s+/)[0]}!`} text={text} tips={tips.map((x) => Number(x.id))} roads={roads.map((x) => Number(x.id))} />;
}
