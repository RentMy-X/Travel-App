import { NextResponse } from "next/server";
import { fuelContext } from "@/app/actions";
import { twistyAt } from "@/lib/fuel";
import { sql } from "@/lib/db";
import { owns } from "@/lib/own";

export const maxDuration = 60;

/** Where a day's road is twisty, for a plan made before that was stored. Kept with the plan, so it is looked up once. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  try {
    const c = await fuelContext(+id);
    if ("error" in c || !c.fuel) return NextResponse.json({});
    const at = c.fuel.twisty_at ?? (await twistyAt(c.points, c.fuel));
    if (!c.fuel.twisty_at) {
      await sql`update travel.legs set fuel = jsonb_set(fuel, '{twisty_at}', ${sql.json(at)})
        where id = ${+id} and (fuel->>'route_km')::int = ${c.fuel.route_km}`;
    }
    return NextResponse.json({ at });
  } catch (e) { console.error("Twisty parts lookup failed", e); return NextResponse.json({}); }
}
