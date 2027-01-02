import { revalidatePath } from "next/cache";
import { sql } from "@/lib/db";
import { fuelContext, nextDayTank } from "@/app/actions";
import { planFuel, stationsInReach } from "@/lib/fuel";
import type { FuelPlan } from "@/lib/types";
import { edits, owns } from "@/lib/own";
import { units } from "@/lib/myUnits";

// Plain requests, not server actions: looking up stations can take a while and must not hold up other buttons.
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** GET ?from=<km>: stations the bike can reach from a fill-up at that point of the day ("Choose another within reach"). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  const c = await fuelContext(+id);
  if ("error" in c) return Response.json({ error: c.error }, { status: 400 });
  const from = Number(new URL(req.url).searchParams.get("from") ?? 0);
  try {
    return Response.json({ max_km: c.vehicle.max_km, stations: await stationsInReach(c.points, c.vehicle, from, { skipped: c.skipped, route: c.route, ferry: c.ferry, startUsed: c.startUsed, ...c.tips }) });
  } catch (e) {
    return Response.json({ error: `Refueling Points could not be looked up (${(e as Error).message}). Try again in a minute.` }, { status: 502 });
  }
}

/**
 * POST { action: "skip" | "choose", stop: index of the day's fuel stop, station: { lat, lon, label } }.
 * skip: never suggest that station again (any trip) and plan the day again. choose: use this station for that stop.
 * Later stops are worked out again. If skipping leaves a gap beyond the bike's range, nothing changes and it says so.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await units();
  const { id } = await params;
  if (!(await edits("legs", id))) return Response.json({ error: "That day no longer exists. Reload the page." }, { status: 404 });
  const body = (await req.json()) as { action: "skip" | "choose"; stop: number; station: { lat: number; lon: number; label?: string } };
  const c = await fuelContext(+id);
  if ("error" in c) return Response.json({ error: c.error }, { status: 400 });
  const old = c.fuel;
  const replaced = old?.stops[body.stop];
  const near = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.abs(a.lat - b.lat) < 0.002 && Math.abs(a.lon - b.lon) < 0.002;
  // Chosen stations before this stop stay; the one being replaced and any later ones are worked out again.
  const keepPins = c.pins.filter((p) => !replaced || (old!.stops.findIndex((s) => near(s, p)) < body.stop && !near(p, replaced)));
  const skipped = body.action === "skip" ? [...c.skipped, body.station] : c.skipped;
  const pins = body.action === "choose" ? [...keepPins, { lat: body.station.lat, lon: body.station.lon }] : keepPins;
  let plan: FuelPlan;
  try {
    plan = await planFuel(c.points, c.vehicle, { skipped, pins, route: c.route, startUsed: c.startUsed, startNear: c.startNear, ferry: c.ferry, ...c.tips });
  } catch (e) {
    return Response.json({ error: `The day could not be planned again (${(e as Error).message}). Nothing was changed.` }, { status: 502 });
  }
  const beyond = (p: FuelPlan | null) => (p?.stops.filter((s) => s.warn).length ?? 0) + (p?.warnings.filter((w) => /^No (fuel station|Refueling Point) found/.test(w)).length ?? 0);
  if (body.action === "skip" && beyond(plan) > beyond(old)) {
    return Response.json({ error: `There's no other Refueling Point within the ${u.d(c.vehicle.max_km)} range here, so ${replaced ? `the stop ${/^(near|\d+ km from) /.test(replaced.name) ? "" : "in "}${u.say(replaced.name.split(" · ").pop()!)}` : "this stop"} stays.` }, { status: 409 });
  }
  if (body.action === "skip") await sql`insert into travel.skipped_stations (lat, lon, label) values (${body.station.lat}, ${body.station.lon}, ${body.station.label ?? "Refueling Point"})`;
  await sql`update travel.legs set fuel = ${sql.json(plan)}, fuel_at = now(), fuel_error = null, fuel_pins = ${sql.json(pins)} where id = ${id}`;
  await nextDayTank(+id, plan);
  revalidatePath(`/trips/${c.tripId}`, "layout");
  return Response.json({});
}
