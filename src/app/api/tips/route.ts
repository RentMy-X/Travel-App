import { sql } from "@/lib/db";
import { readTip } from "@/lib/tipInput";
import type { TipInput } from "@/lib/tipStore";
import type { Tip } from "@/lib/tips";
import { loadTips, markDays } from "@/lib/tipsDb";
import { me } from "@/lib/riders";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const bad = (error: string) => Response.json({ error }, { status: 400 });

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

  const v = await readTip(t);
  if ("error" in v) return bad(v.error!);
  const { lat, lon, radius, type, photo } = v;
  // The number a phone gave a tip that is someone else's: never changed.
  const [row] = await sql<{ id: number }[]>`
    insert into travel.tips (client_id, lat, lon, radius_m, accuracy_m, source, place, type, fuel_status, note, spotted_at)
    values (${id}, ${lat}, ${lon}, ${radius}, ${v.accuracy}, ${v.source}, ${v.place}, ${v.kind}, ${v.fuel}, ${v.note}, ${v.spotted})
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
