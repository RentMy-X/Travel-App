import { SMALL_FROM, SMALL_TO } from "@/lib/gravel";
import { mayLoadMap } from "@/lib/riders";
import { smallRoads } from "@/lib/smallRoads";
import { redirect } from "next/navigation";

/** Map pictures with the small roads, laid over those of api/tile. The same for every rider, so Vercel keeps them too. */
export async function GET(_: Request, { params }: { params: Promise<{ z: string; x: string; y: string }> }) {
  let known: boolean;
  try {
    known = await mayLoadMap();
  } catch (e) {
    console.error("Small roads: login not checked", e);
    return new Response("Try again", { status: 503 });
  }
  if (!known) redirect("/login");
  const p = await params, [z, x, y] = [p.z, p.x, p.y].map(Number);
  if (![z, x, y].every(Number.isInteger) || z < SMALL_FROM || z > SMALL_TO || Math.min(x, y) < 0 || Math.max(x, y) >= 2 ** z) return new Response("Bad tile", { status: 400 });
  return new Response(await smallRoads(z, x, y), {
    headers: { "Content-Type": "image/svg+xml", "Cache-Control": "private, max-age=604800", "Vercel-CDN-Cache-Control": "public, max-age=604800" },
  });
}
