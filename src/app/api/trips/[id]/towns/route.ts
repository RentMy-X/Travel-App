import { revalidatePath } from "next/cache";
import { today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { routeLine, townsNear } from "@/lib/fuel";
import { askNewTowns, newEnd, withoutTowns } from "@/lib/newTowns";
import { withTowns } from "@/lib/suggestStops";
import { BORDER_KM, dayLimits, loadTrip } from "@/lib/trips";
import type { Place } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const at = (p: Place) => `${p.lat},${p.lon}`;
const road = (from: Place, to: Place, via: Place[]) => [from, ...via, to].map(at).join("|");

/** The answer to "Suggest new towns?" after a bike or pace change. { keep: true } leaves the towns as they are. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { keep } = (await req.json().catch(() => ({}))) as { keep?: boolean };
  const t = /^\d+$/.test(id) ? await loadTrip(+id) : null;
  if (!t) return Response.json({ error: "That trip no longer exists." }, { status: 404 });
  const { trip, legs, stays } = t;
  const first = legs.find((l) => l.mode !== "air");
  if (!first) return Response.json({ error: "This trip has no riding days." }, { status: 400 });
  const limit = (await dayLimits())({ vehicle_id: first.vehicle_id, trip_id: trip.id, mode: first.mode }).km;
  if (keep) {
    await sql`update travel.trips set towns_km = ${limit} where id = ${id} and towns_km is not null`;
    revalidatePath("/", "layout");
    return Response.json({ ok: true });
  }
  const now = today();
  // Answered already, for example in another tab.
  if (!askNewTowns(t, limit, now)) return Response.json({ ok: true });
  try {
    const bare = withoutTowns(t, limit, now);
    const plan = await withTowns(bare.legs, bare.stays, { direction: "return", start: trip.start_date, end: trip.end_date, undated: true }, limit, routeLine, townsNear, BORDER_KM);
    if (plan.gaps) return Response.json({ error: "There are not enough towns along the route for this distance. Your towns are still as they were." }, { status: 422 });
    const saved = await sql.begin(async (tx) => {
      const [mine] = await tx`update travel.trips set towns_km = ${limit}, end_date = ${newEnd(t, plan.end)}
        where id = ${id} and towns_km = ${trip.towns_km!} and start_date = ${trip.start_date} and end_date = ${trip.end_date} returning id`;
      const same = await tx<{ id: number; day: string; vehicle_id: number | null; to_place: Place }[]>`
        select id, day::text as day, vehicle_id, to_place from travel.legs where trip_id = ${id} order by seq`;
      // The trip was changed while the towns were being looked up: leave it alone.
      if (!mine || same.length !== legs.length || same.some((l, i) => String(l.id) !== String(legs[i].id) || l.day !== legs[i].day || String(l.vehicle_id) !== String(legs[i].vehicle_id) || at(l.to_place) !== at(legs[i].to_place))) {
        if (mine) await tx`update travel.trips set towns_km = ${trip.towns_km!}, end_date = ${trip.end_date} where id = ${id}`;
        return false;
      }
      // Rides and nights that stay the same keep their row, with the route, fuel stops and answers in it.
      const oldLegs = [...legs], oldStays = [...stays];
      for (const [seq, l] of plan.legs.entries()) {
        const i = oldLegs.findIndex((o) => road(o.from_place, o.to_place, o.via) === road(l.from, l.to, l.via));
        if (i >= 0) {
          const [o] = oldLegs.splice(i, 1);
          await tx`update travel.legs set seq = ${seq}, day = ${l.day}, from_place = ${tx.json(l.from)}, via = ${tx.json(l.via)} where id = ${o.id}`;
        } else {
          await tx`insert into travel.legs (trip_id, seq, day, mode, vehicle_id, support_vehicle_id, from_place, to_place, via)
            values (${id}, ${seq}, ${l.day}, ${first.mode}, ${first.vehicle_id}, ${first.support_vehicle_id}, ${tx.json(l.from)}, ${tx.json(l.to)}, ${tx.json(l.via)})`;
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
      return true;
    });
    if (!saved) return Response.json({ error: "The trip was changed while the towns were being looked up." }, { status: 409 });
    revalidatePath("/", "layout");
    return Response.json({ ok: true, was: daysIn(trip.start_date, trip.end_date) });
  } catch (e) {
    return Response.json({ error: `The towns along your route could not be looked up (${(e as Error).message}). Your towns are still as they were.` }, { status: 502 });
  }
}

const daysIn = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) + 1;
