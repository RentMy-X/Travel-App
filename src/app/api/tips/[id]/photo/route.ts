import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return new Response(null, { status: 404 });
  const [p] = await sql<{ data: Buffer }[]>`select p.data from travel.tip_photos p join travel.tips t on t.id = p.tip_id where t.id = ${id} and t.status <> 'rejected'`;
  if (!p) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(p.data), { headers: { "content-type": "image/jpeg", "x-content-type-options": "nosniff", "cache-control": "private, max-age=60" } });
}
