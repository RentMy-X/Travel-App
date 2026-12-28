import { NextResponse } from "next/server";
import { fuelContext } from "@/app/actions";
import { roadOf } from "@/lib/fuel";
import { fixSig, lookAgain, SURFACE_V, touches, type Surface } from "@/lib/gravel";
import { timeAgain } from "@/lib/roadsDb";
import { surfaceOf } from "@/lib/surface";
import { measureAgain, twisty, TWISTY_V } from "@/lib/twisty";
import type { FuelPlan } from "@/lib/types";
import { sql } from "@/lib/db";
import { owns } from "@/lib/own";

export const maxDuration = 60;

/**
 * Where a day's road is twisty and where it is gravel, for a plan made before that was stored, or while city streets still counted, or before
 * riders told more about the road or towns counted for its time. Kept with the plan, so it is looked up once.
 */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  try {
    const c = await fuelContext(+id);
    if ("error" in c || !c.fuel) return NextResponse.json({});
    const f = c.fuel, { fixes } = c.tips, bends = measureAgain(f), surface = lookAgain(f, fixes), time = timeAgain(f);
    if (!bends && !surface && !time) return NextResponse.json({});
    // Another road now: what was measured before stays, and isn't asked for again.
    const road = await roadOf(c.points, f, fixes), now: Partial<FuelPlan> = {};
    if (bends) Object.assign(now, road ? twisty(road.line, f.route_km) : { twisty_at: f.twisty_at ?? [], twisty_v: TWISTY_V });
    if (surface) {
      const kept: Surface = { gravel: [], unknown: [], told: [], ...f.surface, v: SURFACE_V, sig: fixSig(fixes.filter((x) => touches(x, f.line))) };
      now.surface = (road && (await surfaceOf(road.line, f.route_km, fixes, road.sea))) ?? kept;
      now.surface.sig = kept.sig; // as the screens work it out, from the stored line
    }
    if (time) now.tar_kmh = road?.tarKmh ?? null;
    await sql`update travel.legs set fuel = fuel || ${sql.json(now as never)}
      where id = ${+id} and (fuel->>'route_km')::int = ${f.route_km}`;
    return NextResponse.json({ done: true });
  } catch (e) { console.error("Looking at the road again failed", e); return NextResponse.json({}); }
}
