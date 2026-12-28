import { revalidatePath } from "next/cache";
import { isUndated } from "@/lib/dates";
import { sql } from "@/lib/db";
import { stretchKm } from "@/lib/limits";
import { withProgress } from "@/lib/progress";
import { Pause, TooLong } from "@/lib/suggestStops";
import { wantsScenic } from "@/lib/scenicRoads";
import { chooseTowns, clearTownWork, nightsKept, type Run } from "@/lib/townWork";
import { dayLimits, loadTrip } from "@/lib/trips";
import { owns } from "@/lib/own";
import { units } from "@/lib/myUnits";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Fill in the overnight towns of a new trip, once. { more: true } in the answer: ask again for the next part. With { skip: true } the trip goes on without them. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("trips", id))) return Response.json({ error: "That trip no longer exists." }, { status: 404 });
  return withProgress(req, (run) => stops(req, id, run));
}

async function stops(req: Request, id: string, run: Run): Promise<Response> {
  if (!/^\d+$/.test(id)) return Response.json({ error: "That trip no longer exists." }, { status: 404 });
  const { skip } = (await req.json().catch(() => ({}))) as { skip?: boolean };
  const t = await loadTrip(+id);
  if (!t) return Response.json({ error: "That trip no longer exists." }, { status: 404 });
  if (!t.trip.suggest_stops) return Response.json({ ok: true });
  if (skip) {
    await sql`update travel.trips set suggest_stops = false where id = ${id}`;
    await clearTownWork(id);
    revalidatePath("/", "layout");
    return Response.json({ ok: true });
  }
  const { trip, legs, stays } = t;
  try {
    const first = legs[0];
    const { km: limit, longKm: full } = (await dayLimits())({ vehicle_id: first.vehicle_id, trip_id: trip.id, mode: first.mode });
    const scenic = wantsScenic(trip.pace, trip.road_pref, legs);
    const plan = await chooseTowns(
      trip.id,
      legs.map((l) => ({ day: l.day, from: l.from_place, to: l.to_place, via: l.via })),
      stays.map((s) => ({ place: s.place, check_in: s.check_in, check_out: s.check_out, added: s.added })),
      { direction: trip.direction, start: trip.start_date, end: trip.end_date, undated: isUndated(trip.start_date), ...(trip.road_pref ? { road: trip.road_pref } : {}), ...(trip.pace === "own" ? { full } : {}), ...(scenic ? { scenic } : {}) },
      limit, stretchKm(limit, trip.pace), run,
    );
    const saved = await sql.begin(async (tx) => {
      // Only the first of two requests (two tabs, a second visit) writes the towns.
      const mine = await tx`update travel.trips set suggest_stops = false, towns_km = ${limit}, end_date = ${plan.end},
        direction = ${trip.direction === "sameday" && plan.end > trip.start_date ? "return" : trip.direction} where id = ${id} and suggest_stops and start_date = ${trip.start_date} returning id`;
      if (!mine.length) return false;
      await tx`delete from travel.legs where trip_id = ${id}`;
      await tx`delete from travel.stays where trip_id = ${id}`;
      for (const [seq, l] of plan.legs.entries()) {
        await tx`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, support_vehicle_id, from_place, to_place, via)
          values (${id}, ${seq}, ${l.day}, ${first.mode}, ${first.vehicle_id}, ${first.support_vehicle_id}, ${tx.json(l.from)}, ${tx.json(l.to)}, ${tx.json(l.via)})`;
      }
      for (const [seq, s] of plan.stays.entries()) {
        await tx`insert into travel.stays (trip_id, seq, place, check_in, check_out, added)
          values (${id}, ${seq}, ${tx.json(s.place)}, ${s.check_in}, ${s.check_out}, ${s.added})`;
      }
      return true;
    });
    if (!saved) {
      const [now] = await sql<{ suggest_stops: boolean }[]>`select suggest_stops from travel.trips where id = ${id}`;
      if (now?.suggest_stops) return Response.json({ error: "The trip's dates changed while the towns were being looked up." }, { status: 409 });
    }
    await clearTownWork(id);
    revalidatePath("/", "layout");
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof Pause) return Response.json({ more: true });
    if (e instanceof TooLong) return Response.json({ error: (await units()).say(e.message), final: true }, { status: 422 });
    console.error("Choosing towns failed", e);
    return Response.json({ error: `The towns along your route could not be looked up, because the map service didn't answer.${await nightsKept(id)}`, again: true }, { status: 502 });
  }
}
