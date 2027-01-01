import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { me } from "@/lib/riders";
import { readTip } from "@/lib/tipInput";
import type { TipInput } from "@/lib/tipStore";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bad = (error: string, status = 400) => Response.json({ error }, { status });

/** An admin edits another rider's tip while it waits for the check (Jesse, Jan 1 2027). `seen`: the version they looked at. It stays the rider's tip. */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return bad("Only an admin can do this.", 403);
  const id = Number((await params).id), by = await me();
  const t = (await req.json().catch(() => null)) as (Partial<TipInput> & { seen?: string }) | null;
  if (!t || !Number.isSafeInteger(id)) return bad("This tip can't be read.");
  const v = await readTip(t);
  if ("error" in v) return bad(v.error!);
  if (!v.type) return bad("Choose what the tip is about.");
  const ok = await sql.begin(async (tx) => {
    const [row] = await tx`update travel.tips set lat = ${v.lat}, lon = ${v.lon}, radius_m = ${v.radius}, accuracy_m = ${v.accuracy}, source = ${v.source}, place = ${v.place}, type = ${v.kind}, fuel_status = ${v.fuel}, note = ${v.note}, updated_at = now()
      where id = ${id} and rider_id is distinct from ${by} and type is not null and status = 'new' and updated_at::text = ${String(t.seen)} returning id`;
    if (!row) return false;
    if (v.photo) await tx`insert into travel.tip_photos (tip_id, data) values (${id}, ${v.photo}) on conflict (tip_id) do update set data = excluded.data`;
    else if (t.photo === null) await tx`delete from travel.tip_photos where tip_id = ${id}`;
    return true;
  });
  if (!ok) return bad("This tip changed in the meantime. Close this and look at it again.");
  revalidatePath("/", "layout");
  return Response.json({});
}
