import { fuelContext } from "@/app/actions";
import { exactLine } from "@/lib/gpx";
import { stretchOf } from "@/lib/nav";
import { owns } from "@/lib/own";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** A part of a day's road in full detail (?from=, ?to= in km), as the plan only keeps a point about every km. `line` is null when it can't be had. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  const q = new URL(req.url).searchParams, from = Number(q.get("from")), to = Number(q.get("to"));
  const c = await fuelContext(+id);
  if ("error" in c || !c.fuel || !(from >= 0 && to > from && to <= c.fuel.route_km)) return Response.json({ line: null });
  try {
    const line = await exactLine(c.points, c.fuel, c.tips.fixes);
    return Response.json({ line: line && stretchOf(line, c.fuel.route_km, [from, to]) }, { headers: line ? { "Cache-Control": "private, max-age=600" } : {} });
  } catch (e) {
    console.error("Road for a stretch failed", e);
    return Response.json({ line: null });
  }
}
