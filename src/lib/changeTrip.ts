import { createHash } from "node:crypto";
import type { TransactionSql } from "postgres";
import { addDays, daysBetween, isUndated, today } from "./dates";
import { sql } from "./db";
import { OWN_LEAST, type Pace, paceKm, stretchKm } from "./limits";
import { newEnd, withoutTowns } from "./newTowns";
import type { PlannedLeg, PlannedStay } from "./newTrip";
import { isRoad, roadLike, wanted } from "./roads";
import { wantsScenic } from "./scenicRoads";
import { chooseTowns, type Run } from "./townWork";
import { rememberDays } from "./undoTowns";
import { dayLimits, type loadTrip } from "./trips";
import type { Leg, Place, RoadLike, Trip } from "./types";

type T = NonNullable<Awaited<ReturnType<typeof loadTrip>>>;
/** Another bike, pace or kind of road for the whole trip. */
export type Change = { bike?: number; pace?: Pace; own?: number; road?: RoadLike;
  /** The direct road instead of the scenic ones (lib/scenicRoads.ts). */
  scenic?: false;
  /** One day with its own maximum (lib/ownDay.ts); the days after it may move, and the towns the app chose stay as they are. */
  day?: number };
export type TownPlan = { legs: PlannedLeg[]; stays: PlannedStay[]; end: string };

const at = (p: Place) => `${p.lat},${p.lon}`;
const road = (from: Place, to: Place, via: Place[]) => [from, ...via, to].map(at).join("|");

/** The km a day the trip has, or would have after a change. */
export async function limitAfter({ trip }: T, first: Leg, c: Change = {}): Promise<number> {
  const limitOf = await dayLimits();
  const vehicle_id = c.bike ?? first.vehicle_id;
  return c.pace ? paceKm(limitOf({ vehicle_id, mode: first.mode }).km, c.pace, c.own) : limitOf({ vehicle_id, trip_id: trip.id, mode: first.mode }).km;
}

/** New overnight towns for this limit, or with `drop` only for the rides through those places, without them. `gaps`: there were too few towns along the road for it. */
export async function planTowns(t: T, limit: number, auto: boolean, pace: Trip["pace"], run: Run, drop?: Place[], road = roadLike(t.trip), bike = t.legs.find((l) => l.mode !== "air")?.vehicle_id ?? null): Promise<TownPlan & { gaps: number }> {
  const bare = withoutTowns(t, limit, today(), auto, drop);
  const scenic = wantsScenic(pace, road, t.legs);
  // The rider wants the direct road: also on the rides that stay as they are.
  if (t.legs.some((l) => l.from_place.ride === "direct")) for (const l of bare.legs) if (l.day > today()) l.via = l.via.filter((v) => !v.scenic);
  const full = pace === "own" ? (await dayLimits())({ vehicle_id: bike }).km : undefined;
  const plan = await chooseTowns(t.trip.id, bare.legs, bare.stays, { direction: "return", start: t.trip.start_date, end: t.trip.end_date, undated: true, ...(road === "usual" ? {} : { road }), ...(full ? { full } : {}), ...(scenic ? { scenic } : {}) }, limit, stretchKm(limit, pace), run);
  return { ...plan, end: newEnd(t, plan.end) };
}

/** Changes whenever the trip does, so that a plan is only saved over the trip it was made for. */
export const tripSig = ({ trip, legs, stays }: T, limit: number) =>
  createHash("sha256").update(JSON.stringify([limit, trip.start_date, trip.end_date, trip.towns_km, trip.pace, trip.own_km, trip.road_pref,
    legs.map((l) => [String(l.id), l.day, l.own_km, String(l.vehicle_id), road(l.from_place, l.to_place, l.via)]),
    stays.map((s) => [String(s.id), s.check_in, s.check_out, at(s.place), !!s.keep, s.fixed])])).digest("hex");

/** Days the trip grows by, and the dates it could get. Null when nothing has to be asked: no dates, or no extra days. */
export function growth({ trip, stays }: T, plan: TownPlan) {
  if (stays.some((s) => s.fixed)) return null; // lib/fixedDays.ts has settled the dates then
  const days = daysBetween(trip.end_date, plan.end);
  if (days <= 0 || isUndated(trip.start_date)) return null;
  const start = addDays(trip.start_date, -days);
  return {
    days, later: { start: trip.start_date, end: plan.end },
    // Not once the trip has started, and not into the past.
    earlier: trip.start_date > today() && start >= today() ? { start, end: trip.end_date } : null,
  };
}

/** The same plan, with the extra days before the trip instead of after it. */
export const startEarlier = (plan: TownPlan, n: number): TownPlan => ({
  legs: plan.legs.map((l) => ({ ...l, day: addDays(l.day, -n) })),
  stays: plan.stays.map((s) => ({ ...s, check_in: addDays(s.check_in, -n), check_out: addDays(s.check_out, -n) })),
  end: addDays(plan.end, -n),
});

/** Other roads for the trip: every day to come is planned again, except those with their own choice. */
export const otherRoads = (tx: TransactionSql, tripId: number) => tx`update travel.legs set fuel = null, fuel_error = null, over_ok_km = null
  where trip_id = ${tripId} and mode in ('motorcycle', 'moto_support') and day >= ${today()} and road_pref is null`;

/** The trip gets its own maximum or loses it: the days to come get other roads, without or with motorways. Not those with a maximum of their own. */
export const calmRoads = (tx: TransactionSql, tripId: number) => tx`update travel.legs set fuel = null, fuel_error = null, over_ok_km = null
  where trip_id = ${tripId} and mode in ('motorcycle', 'moto_support') and day >= ${today()} and own_km is null`;

/**
 * Save new towns, together with the change they were made for, all at once or not at all. False when the trip was
 * changed in the meantime. `undo`: the rider can put the days back as they were (lib/undoTowns.ts). Rides and nights that stay the same keep their row, with the route, fuel stops and answers in it.
 */
export async function saveTowns({ trip, legs, stays }: T, first: Leg, plan: TownPlan, limit: number | null, start: string, c: Change = {}, undo = false): Promise<boolean> {
  const id = trip.id, bike = c.bike ?? first.vehicle_id;
  return sql.begin(async (tx) => {
    const [mine] = await tx`select id from travel.trips where id = ${id} and towns_km is not distinct from ${trip.towns_km ?? null}::int and start_date = ${trip.start_date} and end_date = ${trip.end_date} for update`;
    const same = await tx<{ id: number; day: string; vehicle_id: number | null; to_place: Place }[]>`
      select id, day::text as day, vehicle_id, to_place from travel.legs where trip_id = ${id} order by seq`;
    if (!mine || same.length !== legs.length || same.some((l, i) => String(l.id) !== String(legs[i].id) || l.day !== legs[i].day || String(l.vehicle_id) !== String(legs[i].vehicle_id) || at(l.to_place) !== at(legs[i].to_place))) return false;
    const kept = undo ? await rememberDays(tx, id) : null;
    await tx`update travel.trips set towns_km = ${limit}::int, towns_from = ${c.day ? trip.towns_from ?? null : null}::int, start_date = ${start}, end_date = ${plan.end}, pace = ${c.pace ?? trip.pace ?? null},
      own_km = ${(c.pace ? (c.pace === "own" ? c.own : null) : trip.own_km) ?? null}::int, road_pref = ${wanted(c.road ?? roadLike(trip))} where id = ${id}`;
    // Another bike has other fuel stops. Days already ridden stay as they were.
    if (c.bike) {
      await tx`update travel.legs set vehicle_id = ${c.bike}, fuel = case when day < ${today()} then fuel end,
        fuel_error = case when day < ${today()} then fuel_error end, over_ok_km = case when day < ${today()} then over_ok_km end
        where trip_id = ${id} and mode in ('motorcycle', 'moto_support')`;
    }
    if (c.road) await otherRoads(tx, id);
    if (c.pace && (c.pace === "own") !== (trip.pace === "own")) await calmRoads(tx, id);
    const oldLegs = [...legs], oldStays = [...stays];
    for (const [seq, l] of plan.legs.entries()) {
      const i = oldLegs.findIndex((o) => road(o.from_place, o.to_place, o.via) === road(l.from, l.to, l.via));
      if (i >= 0) {
        const [o] = oldLegs.splice(i, 1);
        await tx`update travel.legs set seq = ${seq}, day = ${l.day}, from_place = ${tx.json(l.from)}, via = ${tx.json(l.via)} where id = ${o.id}`;
        if (l.own !== undefined && (l.own ?? null) !== (o.own_km ?? null)) await tx`update travel.legs set own_km = ${l.own}::int, fuel = null, fuel_error = null, over_ok_km = null where id = ${o.id}`;
      } else {
        // The same two towns by another road: the breaks the rider planned stay.
        const breaks = oldLegs.find((o) => at(o.from_place) === at(l.from) && at(o.to_place) === at(l.to))?.break_min ?? null;
        await tx`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, support_vehicle_id, from_place, to_place, via, own_km, road_pref, break_min)
          values (${id}, ${seq}, ${l.day}, ${first.mode}, ${bike}, ${first.support_vehicle_id}, ${tx.json(l.from)}, ${tx.json(l.to)}, ${tx.json(l.via)}, ${l.own ?? null}::int, ${l.road ?? null}, ${breaks}::int)`;
      }
    }
    const planned = plan.stays.map((s) => {
      const i = oldStays.findIndex((o) => at(o.place) === at(s.place));
      return { s, old: i >= 0 ? oldStays.splice(i, 1)[0] : null };
    });
    // Sleeping the same way in every town that goes (camping, say): the new towns get that too.
    const kinds = new Set(oldStays.map((o) => o.accommodation));
    const kind = kinds.size === 1 ? [...kinds][0] : null;
    for (const [seq, { s, old }] of planned.entries()) {
      if (old) await tx`update travel.stays set seq = ${seq}, check_in = ${s.check_in}, check_out = ${s.check_out} where id = ${old.id}`;
      else await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out, added, accommodation)
        values (${id}, ${seq}, ${tx.json(s.place)}, ${s.check_in}, ${s.check_out}, ${s.added}, ${kind})`;
    }
    for (const l of oldLegs) await tx`delete from travel.legs where id = ${l.id}`;
    for (const s of oldStays) await tx`delete from travel.stays where id = ${s.id}`;
    await kept?.done();
    return true;
  });
}

const day = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const place = (p: unknown): p is Place => { const x = p as Place; return !!x && typeof x.name === "string" && Number.isFinite(x.lat) && Number.isFinite(x.lon); };
/** A plan that comes back from the rider's screen with the answer about the dates. */
export function isPlan(p: unknown): p is TownPlan {
  const x = p as TownPlan;
  return !!x && day(x.end) && Array.isArray(x.legs) && x.legs.length > 0 && Array.isArray(x.stays)
    && x.legs.every((l) => day(l.day) && place(l.from) && place(l.to) && Array.isArray(l.via) && l.via.every(place) && (l.own == null || (Number.isInteger(l.own) && l.own >= OWN_LEAST && l.own <= 2000)) && (l.road == null || isRoad(l.road)))
    && x.stays.every((s) => day(s.check_in) && day(s.check_out) && s.check_out > s.check_in && place(s.place) && typeof s.added === "boolean");
}
