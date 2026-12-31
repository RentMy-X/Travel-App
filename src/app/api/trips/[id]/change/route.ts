import { revalidatePath } from "next/cache";
import { setPace, setTripBike, setTripRoads } from "@/app/actions";
import { type Change, growth, isPlan, limitAfter, planTowns, saveTowns, startEarlier, type TownPlan, tripSig } from "@/lib/changeTrip";
import { daysBetween, today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { type FixChoice, keepFixed } from "@/lib/fixedDays";
import { ownWrong } from "@/lib/limits";
import { movesTowns, mustReplan, savesDays } from "@/lib/newTowns";
import { setOwnDay, shortenDay } from "@/lib/ownDay";
import { isRoad } from "@/lib/roads";
import { scenicTrip } from "@/lib/scenicRoads";
import { withProgress } from "@/lib/progress";
import { Pause, TooLong } from "@/lib/suggestStops";
import { clearTownWork, nightsKept, type Run } from "@/lib/townWork";
import { dayLimits, loadTrip } from "@/lib/trips";
import { edits } from "@/lib/own";
import { me } from "@/lib/riders";
import { units } from "@/lib/myUnits";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Body = Change & { grow?: "later" | "earlier"; fix?: FixChoice; plan?: unknown; sig?: string };
type T = NonNullable<Awaited<ReturnType<typeof loadTrip>>>;
const moved = "The trip was changed in the meantime, so nothing was saved. Please try again.";
const no = (error: string, status: number) => Response.json({ error }, { status });

/**
 * Another bike, pace or kind of road for a trip, or the direct road instead of the scenic ones. When the app's towns are too far apart for it, new towns are chosen without asking, and
 * the change is only saved together with them: if that fails, the trip stays as it was. If a trip with dates gets longer, the
 * answer is a question first (`ask`), and the rider's choice comes back with the same plan. So it is when a place on fixed days
 * can't be reached in time any more (`fixAsk`).
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await edits("trips", id))) return Response.json({ error: "That trip no longer exists." }, { status: 404 });
  return withProgress(req, (run) => changeTrip(req, id, run));
}

async function changeTrip(req: Request, id: string, run: Run): Promise<Response> {
  const b = (await req.json().catch(() => ({}))) as Body;
  if (b.day != null) return changeDay(b, id);
  const c: Change = b.scenic === false ? { scenic: false } : b.bike != null ? { bike: Number(b.bike) } : b.road != null ? { road: b.road } : b.pace === "own" ? { pace: "own", own: b.own } : { pace: b.pace };
  if (c.scenic === false) { /* nothing to check */ } else if (c.bike != null) {
    const [v] = Number.isInteger(c.bike) ? await sql`select id from travel.vehicles where rider_id = ${await me()} and id = ${c.bike} and kind = 'motorcycle'` : [];
    if (!v) return no("That motorcycle no longer exists. Reload the page.", 400);
  } else if (c.road != null) {
    if (!isRoad(c.road)) return no("Choose the roads you like.", 400);
  } else if (c.pace !== "leisurely" && c.pace !== "longer" && c.pace !== "own") return no("Choose a pace.", 400);

  const t = /^\d+$/.test(id) ? await loadTrip(+id) : null;
  if (!t) return no("That trip no longer exists.", 404);
  const { trip, legs } = t;
  const change = async () => { if (c.bike != null) await setTripBike(+id, c.bike); else if (c.road) await setTripRoads(+id, c.road); else await setPace(+id, c.pace!, c.own); };
  const first = legs.find((l) => l.mode !== "air");
  if (c.pace === "own") {
    const wrong = ownWrong(c.own, first ? await limitAfter(t, first, { pace: "longer" }) : 0, await units());
    if (wrong) return no(wrong, 400);
  }
  const limit = first ? await limitAfter(t, first, c) : 0;
  if (c.scenic === false) {
    if (!scenicTrip(legs) || !first) return Response.json({ ok: true }); // already done, for example in another tab
    for (const l of legs) if (l.day > today()) l.from_place = { ...l.from_place, ride: "direct" };
  }
  // Other roads take other hours, so the towns the app chose are chosen again.
  if (!first || !(c.road || c.scenic === false ? movesTowns(t, today()) : mustReplan(trip, limit, today()))) {
    const before = first ? await limitAfter(t, first) : 0;
    await change();
    if (first && !c.road) await noteBigger(t, before, limit);
    return Response.json({ ok: true });
  }

  const sig = tripSig(t, limit);
  try {
    let plan: TownPlan;
    if (b.grow || b.fix) {
      if (b.sig !== sig || !isPlan(b.plan)) return no(moved, 409);
      plan = b.plan;
    } else {
      const p = await planTowns(t, limit, true, c.pace ?? trip.pace, run, undefined, c.road, c.bike);
      const nights = (s: { added: boolean; keep?: boolean }[]) => s.filter((x) => x.added).length;
      // Hardly any towns found along the road: the towns there were are better. Days that are too long say so.
      const less = nights(p.stays) - nights(t.stays);
      if (p.gaps && c.scenic !== false && (c.pace === "own" ? less < 0 : less <= 0)) {
        await change();
        await clearTownWork(id);
        await sql`update travel.trips set towns_km = ${limit} where id = ${id}`;
        revalidatePath("/", "layout");
        return Response.json({ ok: true, few: true });
      }
      plan = { legs: p.legs, stays: p.stays, end: p.end };
    }
    const r = await settleAndSave(t, first, plan, sig, limit, c, b, !!c.road || c.scenic === false);
    if (r.ok && (await r.clone().json()).ok) await clearTownWork(id);
    return r;
  } catch (e) {
    if (e instanceof Pause) return Response.json({ more: true });
    if (e instanceof TooLong) return Response.json({ final: true, error: `${(await units()).say(e.message)} Nothing was changed.` }, { status: 422 });
    console.error("Planning again after a change failed", e);
    return no(`Your route could not be planned again, because the map service didn't answer. Nothing was changed. Please try again in a few minutes.${await nightsKept(id)}`, 502);
  }
}

/** The last steps of a change: what fixed days or extra days ask of the rider first, and then saving it. */
async function settleAndSave(t: T, first: T["legs"][number], plan: TownPlan, sig: string, townsKm: number | null, c: Change, b: Body, undo: boolean): Promise<Response> {
  const settled = keepFixed(t, plan, today(), b.fix);
  if (!settled) return no(moved, 409);
  if (settled.ask) return Response.json({ fixAsk: settled.ask, plan, sig });
  const g = growth(t, plan);
  if (g && !b.grow) return Response.json({ ask: g, plan, sig });
  const early = b.grow === "earlier";
  if (early && !g?.earlier) return no("The trip can't start in the past. Let it end later instead.", 400);
  const saved = await saveTowns(t, first, early ? startEarlier(plan, g!.days) : settled.plan, townsKm, early ? g!.earlier!.start : settled.plan.start, c, undo);
  if (!saved) return no(moved, 409);
  revalidatePath("/", "layout");
  return Response.json({ ok: true, was: daysBetween(t.trip.start_date, t.trip.end_date) + 1 });
}

/** The rider's own maximum for one day (Jesse, Dec 27), or with `own` null the trip's pace again. */
async function changeDay(b: Body, id: string): Promise<Response> {
  const t = /^\d+$/.test(id) ? await loadTrip(+id) : null;
  if (!t) return no("That trip no longer exists.", 404);
  const leg = t.legs.find((l) => String(l.id) === String(b.day));
  if (!leg || (leg.mode !== "motorcycle" && leg.mode !== "moto_support")) return no("That day no longer exists. Reload the page.", 404);
  if (leg.day < today()) return no("That day is already over.", 400);
  const only = async (own: number | null, more = {}) => {
    await setOwnDay(leg.id, own);
    revalidatePath("/", "layout");
    return Response.json({ ok: true, ...more });
  };
  if (b.own == null) return only(null);
  const full = await limitAfter(t, leg, { pace: "longer" }), wrong = ownWrong(b.own, full, await units());
  if (wrong) return no(wrong, 400);
  const c: Change = { day: leg.id, own: b.own }, sig = tripSig(t, b.own);
  try {
    let plan: TownPlan | null;
    if (b.grow || b.fix) {
      if (b.sig !== sig || !isPlan(b.plan)) return no(moved, 409);
      plan = b.plan;
    } else plan = await shortenDay(t, leg, b.own, full);
    return plan ? await settleAndSave(t, leg, plan, sig, t.trip.towns_km ?? null, c, b, true) : await only(b.own);
  } catch (e) {
    console.error("Planning a day with its own maximum failed", e);
    return no("A closer town could not be looked up, because the map service didn't answer. Nothing was changed. Please try again in a few minutes.", 502);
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
