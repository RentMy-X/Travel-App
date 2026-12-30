import L from "leaflet";
import { AREA, SMALL_FROM, SMALL_TO } from "@/lib/gravel";

/** A picture that isn't there after this long is asked for again. Longer than the server itself takes to give up (api/tile). */
const SLOW_MS = 10_000, TRIES = 3;

/**
 * The map itself, for every map in the app: small square pictures, sharp ones on a phone's screen. While they load, Leaflet stretches
 * those of the zoom before, which are blurred and have no names. So one that fails or hangs is asked for again.
 */
export const mapPictures = () => patient(L.tileLayer("/api/tile/{z}/{x}/{y}{r}", { maxZoom: 18, updateWhenZooming: false, attribution: "© OpenStreetMap contributors, © Geoapify" }));

/** The small roads on top of it, from our own road data: the map service leaves them out until far zoomed in. */
export const smallRoadPictures = () => patient(L.tileLayer("/api/roads/{z}/{x}/{y}", {
  minZoom: SMALL_FROM, maxZoom: SMALL_TO, updateWhenZooming: false, zIndex: 2, bounds: [[AREA[1], AREA[0]], [AREA[3], AREA[2]]], attribution: "Overture Maps Foundation",
}));

function patient(layer: L.TileLayer): L.TileLayer {
  const waiting = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  const tries = new WeakMap<HTMLElement, number>();
  const stop = (img: HTMLElement) => { clearTimeout(waiting.get(img)); waiting.delete(img); };
  const again = (img: HTMLImageElement) => {
    const n = (tries.get(img) ?? 0) + 1;
    if (n > TRIES) return;
    tries.set(img, n);
    img.src = `${img.src.split("?")[0]}?try=${n}`;
    waiting.set(img, setTimeout(() => again(img), SLOW_MS));
  };
  layer.on("tileloadstart", ({ tile }: L.TileEvent) => waiting.set(tile, setTimeout(() => again(tile as HTMLImageElement), SLOW_MS)));
  layer.on("tileload tileunload tileabort", (e) => stop((e as L.TileEvent).tile));
  layer.on("tileerror", ({ tile }: L.TileErrorEvent) => {
    stop(tile);
    waiting.set(tile, setTimeout(() => again(tile as HTMLImageElement), 1000 * ((tries.get(tile) ?? 0) + 1)));
  });
  layer.on("remove", () => { for (const img of [...waiting.keys()]) stop(img); });
  return layer;
}
