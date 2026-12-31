import { revalidatePath } from "next/cache";
import { isPlan, limitAfter, planTowns, saveTowns, type TownPlan, tripSig } from "@/lib/changeTrip";
import { daysBetween, today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { setLegVia } from "@/app/actions";
import { type FixChoice, keepFixed } from "@/lib/fixedDays";
import { askNewTowns, passedAgain } from "@/lib/newTowns";
import { withProgress } from "@/lib/progress";
import { Pause, TooLong } from "@/lib/suggestStops";
import { clearTownWork, nightsKept, type Run } from "@/lib/townWork";
import { loadTrip } from "@/lib/trips";
import { edits } from "@/lib/own";
import { units } from "@/lib/myUnits";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The answer to "Suggest new towns?" after a bike or pace change. { keep: true } leaves the towns as they are.
 * `pin`: a place to fix on its days first. When fixed days
 * leave a choice, the answer is a question (`ask`), and the rider's `fix` comes back with the same plan. With { back: true } it is the answer to "Ride through ... again?": only the way back is planned again, by the normal route. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await edits("trips", id))) return Response.json({ error: "That trip no longer exists." }, { status: 404 });
  return withProgress(req, (run) => towns(req, id, run));
}

async function towns(req: Request, id: string, run: Run): Promise<Response> {
  const { keep, back, pin, fix, plan: sent, sig: was } = (await req.json().catch(() => ({}))) as { keep?: boolean; back?: boolean; pin?: number | string; fix?: FixChoice; plan?: unknown; sig?: string };
  if (pin != null && !keep && /^\d+$/.test(String(pin))) await sql`update travel.stays set fixed = true where id = ${pin} and trip_id = ${id}`;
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
    await sql`update travel.trips set towns_km = case when towns_km is null then null else ${limit}::int end, towns_from = null where id = ${id}`;
    revalidatePath("/", "layout");
    return Response.json({ ok: true });
  }
  // Answered already, for example in another tab.
  if (back ? !again.length : !askNewTowns(t, limit, today())) return Response.json({ ok: true });
  // The app chooses this trip's towns for the first time: places on both ways were the rider's own, so that isn't asked about.
  if (trip.towns_km == null) for (const p of passedAgain({ trip: { ...trip, towns_km: limit }, legs }, today())) p.back = true;
  const sig = tripSig(t, limit);
  const moved = Response.json({ error: "The trip was changed while the towns were being looked up. Please try again." }, { status: 409 });
  try {
    let plan: TownPlan & { gaps?: number };
    if (fix) {
      if (was !== sig || !isPlan(sent)) return moved;
      plan = sent;
    } else plan = await planTowns(t, limit, false, trip.pace, run, back ? again : undefined);
    // With the rider's own maximum, towns that are too far apart are marked on their day instead.
    const short = !!plan.gaps && trip.pace !== "own";
    if (short) await clearTownWork(id);
    if (short) return Response.json({ error: "There are not enough towns along the route for this distance. Your towns are still as they were." }, { status: 422 });
    const settled = keepFixed(t, plan, today(), fix);
    if (!settled) return moved;
    if (settled.ask) return Response.json({ ask: settled.ask, plan: { legs: plan.legs, stays: plan.stays, end: plan.end }, sig });
    if (!(await saveTowns(t, first, settled.plan, back ? trip.towns_km! : limit, settled.plan.start, {}, true))) return moved;
    await clearTownWork(id);
    revalidatePath("/", "layout");
    return Response.json({ ok: true, was: daysBetween(trip.start_date, trip.end_date) + 1 });
  } catch (e) {
    if (e instanceof Pause) return Response.json({ more: true });
    if (e instanceof TooLong) return Response.json({ final: true, error: `${(await units()).say(e.message)} Your towns are still as they were.` }, { status: 422 });
    console.error("Choosing towns failed", e);
    return Response.json({ error: `The towns along your route could not be looked up, because the map service didn't answer. Your towns are still as they were.${await nightsKept(id)}`, again: true }, { status: 502 });
  }
}
