import { NextResponse } from "next/server";
import { fuelContext } from "@/app/actions";
import { twistyAgain } from "@/lib/fuel";
import { measureAgain, TWISTY_V } from "@/lib/twisty";
import { sql } from "@/lib/db";
import { owns } from "@/lib/own";

export const maxDuration = 60;

/** Where a day's road is twisty, for a plan made before that was stored, or while city streets still counted. Kept with the plan, so it is looked up once. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  try {
    const c = await fuelContext(+id);
    if ("error" in c || !c.fuel) return NextResponse.json({});
    if (!measureAgain(c.fuel)) return NextResponse.json({});
    // Another road now: what was measured before stays, and isn't asked for again.
    const now = (await twistyAgain(c.points, c.fuel)) ?? { twisty_at: c.fuel.twisty_at ?? [], twisty_v: TWISTY_V };
    await sql`update travel.legs set fuel = fuel || ${sql.json(now)}
      where id = ${+id} and (fuel->>'route_km')::int = ${c.fuel.route_km}`;
    return NextResponse.json({ done: true });
  } catch (e) { console.error("Twisty parts lookup failed", e); return NextResponse.json({}); }
}
