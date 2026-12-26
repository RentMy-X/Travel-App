import { revalidatePath } from "next/cache";
import { limitAfter, planTowns, saveTowns } from "@/lib/changeTrip";
import { daysBetween, today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { setLegVia } from "@/app/actions";
import { askNewTowns, passedAgain } from "@/lib/newTowns";
import { withProgress } from "@/lib/progress";
import { Pause, TooLong } from "@/lib/suggestStops";
import { clearTownWork, nightsKept, type Run } from "@/lib/townWork";
import { loadTrip } from "@/lib/trips";
import { owns } from "@/lib/own";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The answer to "Suggest new towns?" after a bike or pace change. { keep: true } leaves the towns as they are.
 * With { back: true } it is the answer to "Ride through ... again?": only the way back is planned again, by the normal route. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("trips", id))) return Response.json({ error: "That trip no longer exists." }, { status: 404 });
  return withProgress(req, (run) => towns(req, id, run));
}

async function towns(req: Request, id: string, run: Run): Promise<Response> {
  const { keep, back } = (await req.json().catch(() => ({}))) as { keep?: boolean; back?: boolean };
  const t = /^\d+$/.test(id) ? await loadTrip(+id) : null;
  if (!t) return Response.json({ error: "That trip no longer exists." }, { status: 404 });
  const { trip, legs } = t;
  const first = legs.find((l) => l.mode !== "air");
  if (!first) return Response.json({ error: "This trip has no riding days." }, { status: 400 });
  const limit = await limitAfter(t, first);
  const again = back ? passedAgain(t, today()) : [];
  if (keep && back) {
    for (const l of legs) if (l.via.some((v) => again.includes(v))) await setLegVia(l.id, l.via.map((v) => (again.includes(v) ? { ...v, back: true } : v)));
    return Response.json({ ok: true });
  }
  if (keep) {
    await sql`update travel.trips set towns_km = ${limit} where id = ${id} and towns_km is not null`;
    revalidatePath("/", "layout");
    return Response.json({ ok: true });
  }
  // Answered already, for example in another tab.
  if (back ? !again.length : !askNewTowns(t, limit, today())) return Response.json({ ok: true });
  try {
    const plan = await planTowns(t, limit, false, trip.pace, run, back ? again : undefined);
    if (plan.gaps) await clearTownWork(id);
    if (plan.gaps) return Response.json({ error: "There are not enough towns along the route for this distance. Your towns are still as they were." }, { status: 422 });
    if (!(await saveTowns(t, first, plan, back ? trip.towns_km! : limit, trip.start_date))) return Response.json({ error: "The trip was changed while the towns were being looked up." }, { status: 409 });
    await clearTownWork(id);
    revalidatePath("/", "layout");
    return Response.json({ ok: true, was: daysBetween(trip.start_date, trip.end_date) + 1 });
  } catch (e) {
    if (e instanceof Pause) return Response.json({ more: true });
    if (e instanceof TooLong) return Response.json({ final: true, error: `${e.message} Your towns are still as they were.` }, { status: 422 });
    console.error("Choosing towns failed", e);
    return Response.json({ error: `The towns along your route could not be looked up, because the map service didn't answer. Your towns are still as they were.${await nightsKept(id)}`, again: true }, { status: 502 });
  }
}
