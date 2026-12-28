import { createHash, randomUUID } from "node:crypto";
import { sql } from "./db";
import { nightLookups, routeLine } from "./fuel";
import type { PlannedLeg, PlannedStay } from "./newTrip";
import { wanted } from "./roads";
import { loadFixes } from "./roadsDb";
import type { RoadLike } from "./types";
import { isUndated } from "./dates";
import type { Progress } from "./progress";
import { maxRideHours, ridingLevels } from "./trips";
import { type NightTown, Pause, type Road, withTowns } from "./suggestStops";

/** How long one request goes on finding nights, when the screen asks for the next part by itself (lib/progressClient.ts). */
const PART_MS = 40_000;
/** Other callers wait for the whole answer. */
const WHOLE_MS = 240_000;
/** One night may take this long with slow map services; after that it is a failure, before the server cuts the request off. */
const NIGHT_MS = 200_000;
const LEASE = "30 seconds";
/** Change it with the border rule, so that nights found under the old one are not carried on from. */
const BORDER_RULE = "half, hours, twisty 30, short ferries, gravel by level";

export type Run = { onProgress: (p: Progress) => void; parts: boolean };
/** `road`: the roads the rider likes. `full`: the limit is the rider's own maximum, and this is the bike's; then the days stay off motorways. `scenic`: look for scenic roads (lib/scenicRoads.ts). */
type TripInfo = Parameters<typeof withTowns>[2] & { road?: RoadLike; full?: number; scenic?: "own" | "leisurely" | null };

/**
 * Chooses the towns for a trip, in parts: every night found is saved, and a next request carries on after the last one.
 * Throws Pause when there is more to do (or another request is busy with it), and TooLong for extreme trips.
 */
export async function chooseTowns(tripId: number, legs: PlannedLeg[], stays: PlannedStay[], trip: TripInfo, limit: number, stretch: number, run: Run) {
  const hours = await maxRideHours(), level = (await ridingLevels())(tripId);
  const sig = createHash("sha256").update(JSON.stringify([legs, stays, trip, limit, stretch, hours, level, BORDER_RULE])).digest("hex");
  const owner = randomUUID(), began = Date.now();
  await sql`insert into travel.town_work (trip_id, sig) values (${tripId}, ${sig}) on conflict (trip_id) do update
    set sig = excluded.sig, roads = '{}', nights = '{}', progress = null, owner = null, lease = null, updated_at = now()
    where town_work.sig <> excluded.sig or town_work.updated_at < now() - interval '3 days'`;
  const [row] = await sql<{ roads: Record<string, Road>; nights: Record<string, NightTown[]> }[]>`
    update travel.town_work set owner = ${owner}, lease = now() + ${LEASE}::interval
    where trip_id = ${tripId} and sig = ${sig} and (lease is null or lease < now()) returning roads, nights`;
  if (!row) {
    // Another request is busy with it, for example from before the app was closed: show how far that one is.
    const [other] = await sql<{ progress: Progress | null }[]>`select progress from travel.town_work where trip_id = ${tripId} and sig = ${sig}`;
    if (other?.progress) run.onProgress(other.progress);
    await new Promise((r) => setTimeout(r, 2000));
    throw new Pause();
  }
  // Only the request that holds the work saves to it; one that lost it stops.
  const mine = (rows: { length: number }) => { if (!rows.length) throw new Pause(); };
  // One query at a time: overlapping ones can hang Supabase's pooler (lib/db.ts).
  let last: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(query: () => PromiseLike<T>): Promise<T> => {
    const p = last.then(query);
    last = p.catch(() => {});
    return p;
  };
  const night = nightLookups(), fixes = await loadFixes();
  let since = began, progress: Progress | null = null;
  const alive = () => { if (Date.now() - since > NIGHT_MS) throw new Error("the map services are very slow right now"); };
  // The work stays this request's for as long as it runs. If the server stops, another request can go on soon.
  const beat = setInterval(() => {
    inTurn(() => sql`update travel.town_work set lease = now() + ${LEASE}::interval where trip_id = ${tripId} and owner = ${owner}`).catch((e) => console.error("Keeping the town work failed", e));
  }, 10_000);
  try {
    return await withTowns(legs, stays, trip, limit, (points) => routeLine(points, fixes, wanted(trip.road ?? "usual"), trip.full != null),
      async (line, km, within) => { alive(); return night.towns(line, km, within); }, async (t) => { alive(); return night.has(t); }, stretch, {
        hours, level, full: trip.full, scenic: trip.scenic, // One extra day each way for a scenic road, but none on a trip with dates or one with many rides.
        spare: isUndated(trip.start) && legs.filter((l) => !l.fixed).length <= 2 ? 1 : 0,
        onProgress: (p) => { progress = p; run.onProgress(p); },
        until: began + (run.parts ? PART_MS : WHOLE_MS),
        work: {
          roads: row.roads, nights: row.nights,
          saveRoad: async (k, r) => mine(await inTurn(() => sql`update travel.town_work set roads = roads || ${sql.json({ [k]: r })}, updated_at = now()
            where trip_id = ${tripId} and owner = ${owner} returning trip_id`)),
          saveNights: async (k, n) => {
            mine(await inTurn(() => sql`update travel.town_work set nights = nights || ${sql.json({ [k]: n } as never)}, progress = ${sql.json(progress as never)}, updated_at = now()
              where trip_id = ${tripId} and owner = ${owner} returning trip_id`));
            since = Date.now();
          },
        },
      });
  } finally {
    clearInterval(beat);
    await inTurn(() => sql`update travel.town_work set lease = null where trip_id = ${tripId} and owner = ${owner}`);
  }
}

/** Once the towns are in the trip, or the rider goes on without them. */
export const clearTownWork = (tripId: number | string) => sql`delete from travel.town_work where trip_id = ${tripId}`;

/** Nights found so far for a trip that isn't finished, for the message after a failure. */
export async function nightsKept(tripId: number | string): Promise<string> {
  const [r] = await sql<{ n: number }[]>`select coalesce((select sum(jsonb_array_length(value)) from jsonb_each(nights)), 0)::int as n from travel.town_work where trip_id = ${tripId}`;
  return r?.n ? ` The ${r.n === 1 ? "night" : `${r.n} nights`} found so far ${r.n === 1 ? "is" : "are"} kept: try again in a few minutes and the app carries on from there.` : "";
}
