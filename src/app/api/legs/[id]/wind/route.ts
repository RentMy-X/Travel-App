import { sql } from "@/lib/db";
import { loadTrip } from "@/lib/trips";
import { today } from "@/lib/dates";
import { checkWind, windDue, windFresh, windTag, windText, type WindResult } from "@/lib/wind";
import { owns } from "@/lib/own";
import { units } from "@/lib/myUnits";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Wind warnings for one riding day: only within the next few days, refreshed every 3 hours. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await units();
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  const [row] = await sql<{ trip_id: number; wind: WindResult | null }[]>`select trip_id, wind from travel.legs where id = ${id}`;
  if (!row) return Response.json({ error: "That day no longer exists." }, { status: 404 });
  const t = await loadTrip(Number(row.trip_id));
  const leg = t?.legs.find((l) => String(l.id) === String(id));
  if (!leg || leg.mode === "air" || !leg.fuel?.line?.length || !windDue(leg.day, today())) return Response.json({ due: false });
  let w = row.wind;
  if (!windFresh(w, leg)) {
    try {
      w = await checkWind(leg);
      await sql`update travel.legs set wind = ${sql.json(w)} where id = ${id}`;
    } catch {
      return Response.json({ due: true, error: "The wind forecast couldn't be checked right now." });
    }
  }
  return Response.json({ due: true, warnings: w.warnings.map((x) => windText(x, u)), tag: windTag(w.warnings), checked_at: w.checked_at });
}
