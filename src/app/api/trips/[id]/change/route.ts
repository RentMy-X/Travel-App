import { revalidatePath } from "next/cache";
import { setPace, setTripBike, setTripRoads } from "@/app/actions";
import { type Change, growth, isPlan, limitAfter, planTowns, saveTowns, startEarlier, type TownPlan, tripSig } from "@/lib/changeTrip";
import { daysBetween, today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { type FixChoice, keepFixed } from "@/lib/fixedDays";
import { movesTowns, mustReplan, savesDays } from "@/lib/newTowns";
import { isRoad } from "@/lib/roads";
import { withProgress } from "@/lib/progress";
import { Pause, TooLong } from "@/lib/suggestStops";
import { clearTownWork, nightsKept, type Run } from "@/lib/townWork";
import { dayLimits, loadTrip } from "@/lib/trips";
import { owns } from "@/lib/own";
import { me } from "@/lib/riders";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Body = Change & { grow?: "later" | "earlier"; fix?: FixChoice; plan?: unknown; sig?: string };
const no = (error: string, status: number) => Response.json({ error }, { status });

/**
 * Another bike, pace or kind of road for a trip. When the app's towns are too far apart for it, new towns are chosen without asking, and
 * the change is only saved together with them: if that fails, the trip stays as it was. If a trip with dates gets longer, the
 * answer is a question first (`ask`), and the rider's choice comes back with the same plan. So it is when a place on fixed days
 * can't be reached in time any more (`fixAsk`).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("trips", id))) return Response.json({ error: "That trip no longer exists." }, { status: 404 });
  return withProgress(req, (run) => changeTrip(req, id, run));
}

async function changeTrip(req: Request, id: string, run: Run): Promise<Response> {
  const b = (await req.json().catch(() => ({}))) as Body;
  const c: Change = b.bike != null ? { bike: Number(b.bike) } : b.road != null ? { road: b.road } : { pace: b.pace };
  if (c.bike != null) {
    const [v] = Number.isInteger(c.bike) ? await sql`select id from travel.vehicles where rider_id = ${await me()} and id = ${c.bike} and kind = 'motorcycle'` : [];
    if (!v) return no("That motorcycle no longer exists. Reload the page.", 400);
  } else if (c.road != null) {
    if (!isRoad(c.road)) return no("Choose the roads you like.", 400);
  } else if (c.pace !== "leisurely" && c.pace !== "longer") return no("Choose a pace.", 400);

  const t = /^\d+$/.test(id) ? await loadTrip(+id) : null;
  if (!t) return no("That trip no longer exists.", 404);
  const { trip, legs } = t;
  const change = async () => { if (c.bike != null) await setTripBike(+id, c.bike); else if (c.road) await setTripRoads(+id, c.road); else await setPace(+id, c.pace!); };
  const first = legs.find((l) => l.mode !== "air");
  const limit = first ? await limitAfter(t, first, c) : 0;
  // Other roads take other hours, so the towns the app chose are chosen again.
  if (!first || !(c.road ? movesTowns(t, today()) : mustReplan(trip, limit, today()))) {
    const before = first ? await limitAfter(t, first) : 0;
    await change();
    if (first && !c.road) await noteBigger(t, before, limit);
    return Response.json({ ok: true });
  }

  const sig = tripSig(t, limit);
  const moved = "The trip was changed in the meantime, so nothing was saved. Please try again.";
  try {
    let plan: TownPlan;
    if (b.grow || b.fix) {
      if (b.sig !== sig || !isPlan(b.plan)) return no(moved, 409);
      plan = b.plan;
    } else {
      const p = await planTowns(t, limit, true, c.pace ?? trip.pace, run, undefined, c.road);
      const nights = (s: { added: boolean; keep?: boolean }[]) => s.filter((x) => x.added).length;
      // Hardly any towns found along the road: the towns there were are better. Days that are too long say so.
      if (p.gaps && nights(p.stays) <= nights(t.stays)) {
        await change();
        await clearTownWork(id);
        await sql`update travel.trips set towns_km = ${limit} where id = ${id}`;
        revalidatePath("/", "layout");
        return Response.json({ ok: true, few: true });
      }
      plan = { legs: p.legs, stays: p.stays, end: p.end };
    }
    const settled = keepFixed(t, plan, today(), b.fix);
    if (!settled) return no(moved, 409);
    if (settled.ask) return Response.json({ fixAsk: settled.ask, plan, sig });
    const g = growth(t, plan);
    if (g && !b.grow) return Response.json({ ask: g, plan, sig });
    const early = b.grow === "earlier";
    if (early && !g?.earlier) return no("The trip can't start in the past. Let it end later instead.", 400);
    const saved = await saveTowns(t, first, early ? startEarlier(plan, g!.days) : settled.plan, limit, early ? g!.earlier!.start : settled.plan.start, c, !!c.road);
    if (!saved) return no(moved, 409);
    await clearTownWork(id);
    revalidatePath("/", "layout");
    return Response.json({ ok: true, was: daysBetween(trip.start_date, trip.end_date) + 1 });
  } catch (e) {
    if (e instanceof Pause) return Response.json({ more: true });
    if (e instanceof TooLong) return Response.json({ final: true, error: `${e.message} Nothing was changed.` }, { status: 422 });
    console.error("Planning again after a change failed", e);
    return no(`Your route could not be planned again, because the map service didn't answer. Nothing was changed. Please try again in a few minutes.${await nightsKept(id)}`, 502);
  }
}

/** After a change to a limit the towns still fit: ask "New towns?" (lib/newTowns.ts), but only when a bigger limit can save a riding day. */
async function noteBigger(t: NonNullable<Awaited<ReturnType<typeof loadTrip>>>, before: number, limit: number) {
  const { id, towns_km, towns_from, suggest_stops } = t.trip;
  if (suggest_stops) return;
  const was = towns_km ?? towns_from ?? before;
  const ask = limit > was && savesDays(t, limit, today(), await dayLimits());
  if (towns_km == null) await sql`update travel.trips set towns_from = ${ask ? was : null}::int where id = ${id}`;
  else if (limit > was && !ask) await sql`update travel.trips set towns_km = ${limit} where id = ${id}`;
  revalidatePath("/", "layout");
}
