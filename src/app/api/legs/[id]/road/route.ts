import { NextResponse } from "next/server";
import { fuelContext } from "@/app/actions";
import { otherRoad, thinLine } from "@/lib/fuel";
import { sql } from "@/lib/db";
import { owns } from "@/lib/own";

export const maxDuration = 60;

/** The road a day's plan does not use, for a plan made before that line was stored. Kept with the plan, so it is looked up once. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  try {
    const c = await fuelContext(+id);
    if ("error" in c || !c.fuel) return NextResponse.json({});
    const key = c.fuel.ferry ? "ferry" : "route_alt", open = c.fuel[key];
    if (!open || open.decided) return NextResponse.json({});
    const road = open.other ? null : await otherRoad(c.points, c.fuel), line = open.other ?? (road && thinLine(road));
    if (line && !open.other) {
      await sql`update travel.legs set fuel = jsonb_set(fuel, ${[key, "other"]}::text[], ${sql.json(line)})
        where id = ${+id} and fuel->${key}->>'decided' = 'false' and (fuel->>'route_km')::int = ${c.fuel.route_km}`;
    }
    return NextResponse.json({ line });
  } catch (e) { console.error("Second road for the map failed", e); return NextResponse.json({}); }
}
