import { addDays, isUndated, iso, today, tripDay } from "@/lib/dates";
import { sql } from "@/lib/db";
import { me } from "@/lib/riders";
import { fixSavedNames } from "@/lib/savedNames";
import { tripTitles } from "@/lib/title";
import { days, hasBeeline, short } from "@/lib/tripSteps";
import type { Leg, Trip } from "@/lib/types";

export const dynamic = "force-dynamic";

/** For the "Trip alerts" phone app (android/): the planned motorcycle days still to come, soonest first, trips without dates last. Only reads. */
export async function GET() {
  const rider = await me(), from = addDays(today(), -1);
  await fixSavedNames();
  const trips = await sql<Pick<Trip, "id" | "name" | "direction" | "start_date">[]>`
    select t.id, t.name, t.direction, t.start_date from travel.trips t
    where t.rider_id = ${rider} and t.end_date >= ${from}
      and not exists (select 1 from travel.trips n where coalesce(n.family_id, n.id) = coalesce(t.family_id, t.id) and n.version > t.version)
    order by t.start_date, t.id`;
  if (!trips.length) return Response.json({ days: [] });
  const legs = await sql<Leg[]>`select * from travel.legs where rider_id = ${rider} and trip_id in ${sql(trips.map((t) => t.id))} order by trip_id, seq`;
  const list = trips.flatMap((t) => {
    const own = legs.filter((l) => String(l.trip_id) === String(t.id)), names = tripTitles(t.name, t.direction, own), start = iso(t.start_date);
    const trip = (t.name ?? "").trim() ? names.title : names.route || names.title;
    return own.filter((l) => hasBeeline(l) && (isUndated(iso(l.day)) || iso(l.day) >= from)).map((l) => ({
      id: Number(l.id), trip, day: tripDay(start, iso(l.day)), date: isUndated(iso(l.day)) ? null : iso(l.day),
      title: `${short(l.from_place.name)} to ${short(l.to_place.name)}`,
      facts: `${l.fuel!.route_km} km, ${l.fuel!.stops.length ? days(l.fuel!.stops.length, "fuel stop") : "no fuel stop"}`,
    }));
  });
  return Response.json({ days: list.sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9")) });
}
