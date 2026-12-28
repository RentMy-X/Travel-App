import { takeIn, type Answers } from "@/lib/signups";

export const dynamic = "force-dynamic";
const MOST = 2_000_000;

/** The Google Form's own script reports here (lib/signups.ts). No login: it shows a key instead. It never gives back anything about a rider. */
export async function POST(request: Request) {
  const no = (status: number) => Response.json({ error: "Not accepted" }, { status });
  const text = await request.text();
  if (text.length > MOST) return no(413);
  let body: { key?: unknown; rows?: unknown };
  try { body = JSON.parse(text); } catch { return no(400); }
  if (typeof body?.key !== "string" || !/^[\w-]{43}$/.test(body.key)) return no(401);
  if (!Array.isArray(body.rows)) return no(400);
  const rows: Answers[] = [];
  for (const r of body.rows) {
    const at = new Date(String(r?.at));
    if (typeof r?.id !== "string" || !r.id || r.id.length > 300 || isNaN(+at) || !Array.isArray(r.answers)) return no(400);
    rows.push({ id: r.id, at: at.toISOString(), answers: r.answers.slice(0, 40).map((a: unknown) => { const [q, v] = Array.isArray(a) ? a : []; return [clean(q, 300), clean(v, 1000)] as [string, string]; }) });
  }
  const remove = await takeIn(body.key, rows);
  return remove ? Response.json({ remove }) : no(401);
}
const clean = (x: unknown, most: number) => String(x ?? "").replace(/\0/g, "").trim().slice(0, most);
