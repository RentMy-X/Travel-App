import { sql } from "@/lib/db";
import { rider } from "@/lib/riders";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const who = await rider();
  if (!/^\d+$/.test(id)) return new Response(null, { status: 404 });
  const [p] = await sql<{ data: Buffer }[]>`select p.data from travel.tip_photos p join travel.tips t on t.id = p.tip_id 
    where t.id = ${id} and (t.rider_id = ${who.id} or t.status = 'approved' or (${who.is_admin} and t.type is not null))`;
  if (!p) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(p.data), { headers: { "content-type": "image/jpeg", "x-content-type-options": "nosniff", "cache-control": "private, max-age=60" } });
}
