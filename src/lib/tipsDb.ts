import { NEAR_FUEL_KM } from "./nearFuel";
import { sql } from "./db";
import { today } from "./dates";
import { haversineKm } from "./geo";
import { renameText } from "./names";
import { blockedOn, blocks, goodStops, inSpot, SCENIC_RADIUS, tipDay, TIP_KM, type Tip } from "./tips";
import type { FuelPlan } from "./types";
import { me } from "./riders";

/** What a tip is about, and its radius, as the rest of the app knows them (see SCENIC_RADIUS). For a table called `t`. */
export const KIND = () => sql`case when t.type = 'view' and t.radius_m = ${SCENIC_RADIUS} then 'scenic' else t.type end as type, case when t.type = 'fuel' or t.type is null then t.radius_m else 300 end as radius_m`;

/** The tips that count for the rider, newest first: their own (also while they wait for the check, or if they aren't shared), and approved ones of others. */
export async function loadTips(): Promise<Tip[]> {
  const rider = await me();
  const rows = await sql<(Omit<Tip, "spotted_at"> & { spotted_at: Date })[]>`
    select t.id, client_id, lat, lon, ${KIND()}, accuracy_m, source, place, fuel_status, note, spotted_at,
      exists (select 1 from travel.tip_photos p where p.tip_id = t.id) as has_photo,
      t.rider_id is not distinct from ${rider} as mine, t.status
    from travel.tips t where t.rider_id = ${rider} or t.status = 'approved' order by spotted_at desc, id desc`;
  return rows.map((r) => ({ ...r, place: r.place && renameText(r.place, [r]), spotted_at: r.spotted_at.toISOString() }));
}

/** What planning a day's fuel takes from the tips: stations that are out, good ones, and how far the rider already is. */
export function tipOpts(tips: Tip[], day: string) {
  // Standing at a closed station today, the next one should be further on, not back where the rider came from.
  const passed = day === today() ? tips.filter((t) => t.source === "gps" && tipDay(t) === day && blocks(t, day, tips)).map((t) => ({ lat: t.lat, lon: t.lon })) : [];
  return { blocked: blockedOn(tips, day), good: goodStops(tips), passed };
}

/**
 * After a fuel tip changed: riding days still to come that it touches are planned again when they are next opened. The old plan
 * stays until the new one is there, so a rider without signal never loses it.
 */
export async function markDays(before: Tip[], after: Tip[], spots: { lat: number; lon: number; radius_m: number }[]) {
  const legs = await sql<{ id: number; day: string; fuel: FuelPlan }[]>`
    select id, day::text as day, fuel from travel.legs where rider_id = ${await me()} and fuel is not null and mode <> 'air' and day >= ${today()}`;
  const ids = legs.filter(({ day, fuel }) => {
    const was = blockedOn(before, day), now = blockedOn(after, day);
    const near = (km: number, pts: [number, number][]) => spots.some((s) => pts.some((p) => haversineKm(p, [s.lat, s.lon]) <= km));
    const key = (l: typeof was) => l.map((b) => `${b.lat},${b.lon},${b.m}`).sort().join("|");
    if (key(was) === key(now)) return false;
    const line = fuel.line ?? [];
    // The day's end: whether there is fuel decides the tank for the next day.
    if (fuel.stops.some((s) => inSpot(s, now)) || near(fuel.dest_fuel === false ? NEAR_FUEL_KM : TIP_KM, line.slice(-1))) return true;
    // A station that is back in use may be the better stop.
    return was.some((b) => !now.some((n) => n.lat === b.lat && n.lon === b.lon)) && near(2, line);
  }).map((l) => l.id);
  if (ids.length) await sql`update travel.legs set fuel_at = null where id in ${sql(ids)}`;
}
