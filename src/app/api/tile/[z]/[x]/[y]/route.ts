import { geoapifyKey, gTileUrl } from "@/lib/geoapify";
import { me } from "@/lib/riders";

/**
 * Map tiles for the app's maps. With a Geoapify key the tile is fetched here, so the key never reaches the browser;
 * without one, the browser is sent to the free OpenStreetMap tile server.
 */
export async function GET(_: Request, { params }: { params: Promise<{ z: string; x: string; y: string }> }) {
  await me();
  const { z, x, y } = await params;
  const yy = y.replace(/\.png$/, "");
  const [zi, xi, yi] = [z, x, yy].map(Number);
  if (![zi, xi, yi].every(Number.isInteger) || zi < 0 || zi > 20) return new Response("Bad tile", { status: 400 });
  if (geoapifyKey()) {
    try {
      const r = await fetch(gTileUrl(zi, xi, yi), { signal: AbortSignal.timeout(10000) });
      if (r.ok) {
        return new Response(await r.arrayBuffer(), {
          headers: { "Content-Type": r.headers.get("Content-Type") ?? "image/png", "Cache-Control": "private, max-age=604800" },
        });
      }
    } catch { /* fall through to OpenStreetMap */ }
  }
  return Response.redirect(`https://tile.openstreetmap.org/${zi}/${xi}/${yi}.png`, 302);
}
