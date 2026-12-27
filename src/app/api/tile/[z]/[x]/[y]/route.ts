import { geoapifyKey, gTileUrl } from "@/lib/geoapify";
import { mayLoadMap } from "@/lib/riders";
import { redirect } from "next/navigation";

/**
 * Map tiles for the app's maps ("@2x" after y: a sharp one). With a Geoapify key the tile is fetched here, so the key never
 * reaches the browser; without one, the browser is sent to the free OpenStreetMap tile server.
 * Must be quick: a map asks for dozens at once, and shows a stretched, blurred one without names until the right one is there.
 */
export async function GET(_: Request, { params }: { params: Promise<{ z: string; x: string; y: string }> }) {
  let known: boolean;
  try {
    known = await mayLoadMap();
  } catch (e) {
    console.error("Map tile: login not checked", e);
    return new Response("Try again", { status: 503 });
  }
  if (!known) redirect("/login");
  const { z, x, y } = await params;
  const sharp = y.endsWith("@2x"), yy = y.replace(/@2x$/, "");
  const [zi, xi, yi] = [z, x, yy].map(Number);
  if (![zi, xi, yi].every(Number.isInteger) || zi < 0 || zi > 20) return new Response("Bad tile", { status: 400 });
  if (geoapifyKey()) {
    try {
      const r = await fetch(gTileUrl(zi, xi, yi, sharp), { signal: AbortSignal.timeout(5000) });
      if (r.ok) {
        return new Response(await r.arrayBuffer(), {
          headers: {
            "Content-Type": r.headers.get("Content-Type") ?? "image/png", "Cache-Control": "private, max-age=604800",
            // Vercel keeps it too, for all riders: faster, and no second charge. A map picture has nothing of a rider in it.
            "Vercel-CDN-Cache-Control": "public, max-age=604800",
          },
        });
      }
      console.error(`Map tile: Geoapify answered ${r.status}, using OpenStreetMap`);
    } catch (e) { console.error("Map tile: Geoapify failed, using OpenStreetMap", e); }
  }
  return Response.redirect(`https://tile.openstreetmap.org/${zi}/${xi}/${yi}.png`, 302);
}
