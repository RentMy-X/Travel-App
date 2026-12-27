import { sql } from "@/lib/db";
import { stationsAround } from "@/lib/fuel";
import { reverseTown } from "@/lib/geo";
import type { TipInput } from "@/lib/tipStore";
import { SCENIC_RADIUS, TIP_TYPES, type Tip } from "@/lib/tips";
import { loadTips, markDays } from "@/lib/tipsDb";
import { me } from "@/lib/riders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const num = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max;
const bad = (error: string) => Response.json({ error }, { status: 400 });
const MAX_PHOTO = 3_000_000;

/** GET: the spots that still need their details, for the phone to ask about at a good moment. */
export async function GET() {
  return Response.json({ open: (await loadTips()).filter((t) => t.mine && !t.type) });
}

/**
 * Save a tip from the phone: new, changed or deleted. Sending the same one again is harmless (it is found by its
 * client_id), which is what lets a phone without signal keep trying.
 */
export async function POST(req: Request) {
  const rider = await me();
  const t = (await req.json().catch(() => null)) as Partial<TipInput> | null;
  if (!t || !UUID.test(t.client_id ?? "")) return bad("This tip can't be read.");
  const id = t.client_id!;
  const before = await loadTips();
  const old = before.find((x) => x.client_id === id && x.mine);

  if (t.deleted) {
    await sql`delete from travel.tips where client_id = ${id} and rider_id = ${rider}`;
    if (old?.type === "fuel") await markDays(before, await loadTips(), [old]);
    return Response.json({});
  }

  if (!num(t.lat, 90) || !num(t.lon, 180)) return bad("This tip has no place.");
  const type = t.type ?? null;
  if (type && !TIP_TYPES.some((x) => x.type === type)) return bad("Choose what the tip is about.");
  const fuel = type === "fuel" ? t.fuel_status : null;
  if (type === "fuel" && !["closed", "nofuel", "open", "good"].includes(fuel ?? "")) return bad("Choose what you found at the fuel stop.");
  const spotted = Number.isFinite(Date.parse(t.spotted_at ?? "")) ? new Date(Math.min(Date.parse(t.spotted_at!), Date.now())) : new Date();
  const photo = typeof t.photo === "string" ? Buffer.from(t.photo.replace(/^data:image\/jpeg;base64,/, ""), "base64") : null;
  if (photo && (photo.length > MAX_PHOTO || photo[0] !== 0xff || photo[1] !== 0xd8)) return bad("The photo can't be used.");

  let { lat, lon } = t as { lat: number; lon: number };
  let radius = t.radius_m && num(t.radius_m, 5000) ? Math.round(Math.max(50, t.radius_m)) : 300;
  // Details that were filled in without signal: the rider couldn't pick the station, so take the one they stood at.
  if (type === "fuel" && t.source === "gps" && !t.station) {
    try {
      const s = (await stationsAround(lat, lon, 500))[0];
      if (s) { lat = s.lat; lon = s.lon; radius = 150; }
    } catch (e) { console.error("Station lookup for a tip failed", e); }
  }
  let place = t.place?.trim().slice(0, 200) || null;
  if (!place) { try { place = (await reverseTown(lat, lon)) || null; } catch { /* shown without a town */ } }

  if (type && type !== "fuel") radius = type === "scenic" ? SCENIC_RADIUS : 300;
  // The number a phone gave a tip that is someone else's: never changed.
  const [row] = await sql<{ id: number }[]>`
    insert into travel.tips (client_id, lat, lon, radius_m, accuracy_m, source, place, type, fuel_status, note, spotted_at)
    values (${id}, ${lat}, ${lon}, ${radius}, ${num(t.accuracy_m, 1e6) ? Math.round(t.accuracy_m) : null}, ${t.source === "place" ? "place" : "gps"}, ${place}, ${type === "scenic" ? "view" : type}, ${fuel ?? null},
      ${(t.note ?? "").trim().slice(0, 2000)}, ${spotted})
    on conflict (client_id) do update set lat = excluded.lat, lon = excluded.lon, radius_m = excluded.radius_m, accuracy_m = excluded.accuracy_m, source = excluded.source,
      place = excluded.place, type = excluded.type, fuel_status = excluded.fuel_status, note = excluded.note, spotted_at = excluded.spotted_at, updated_at = now()
      where tips.rider_id = ${rider}
    returning id`.catch((e) => { if ((e as { code?: string }).code === "42501") return []; throw e; });
  if (!row) return bad("This tip can't be saved.");
  if (photo) await sql`insert into travel.tip_photos (tip_id, data) values (${row.id}, ${photo}) on conflict (tip_id) do update set data = excluded.data`;
  else if (t.photo === null) await sql`delete from travel.tip_photos where tip_id = ${row.id}`;

  if (type === "fuel" || old?.type === "fuel") await markDays(before, await loadTips(), [{ lat, lon, radius_m: radius } as Tip, ...(old ? [old] : [])]);
  return Response.json({});
}
