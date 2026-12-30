import { SMALL_COLOUR as COLOUR, SMALL_FROM } from "./gravel";
import { GRAVEL, kindOf, tileRoads } from "./roadFile";

/** A road is kept with the degree it starts in: look this far around the picture for roads that come in from there. */
const AROUND = 0.2;
const SIZE = 1024;

/**
 * One map picture (256 by 256, as SVG so that it is sharp on every phone) with the small roads, from data/roads.bin: secondary and tertiary
 * roads, from zoom 10 the smallest ones too. The map service leaves them out until far zoomed in (a rider, Dec 30).
 */
export async function smallRoads(z: number, x: number, y: number): Promise<string> {
  const n = 2 ** z, lonAt = (v: number) => (v / n) * 360 - 180, latAt = (v: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * v) / n))) * 180) / Math.PI;
  const px = (lon: number) => (((lon + 180) / 360) * n - x) * SIZE;
  const py = (lat: number) => (((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n - y) * SIZE;
  const [west, east, south, north] = [lonAt(x), lonAt(x + 1), latAt(y + 1), latAt(y)];
  const keys: string[] = [];
  for (let a = Math.floor(west - AROUND); a <= Math.floor(east + AROUND); a++) for (let b = Math.floor(south - AROUND); b <= Math.floor(north + AROUND); b++) keys.push(`${a},${b}`);
  const paths = { gravel: "", other: "" }, least = z < 10 ? 4 : 5;
  for (const roads of await Promise.all(keys.map(tileRoads))) for (const { kind, count, lat, lon } of roads) {
    const { cls, surface } = kindOf(kind);
    if (cls < 3 || cls > least) continue;
    let p = 0, d = "";
    for (const c of count) {
      let w = Infinity, e = -Infinity, s = Infinity, t = -Infinity;
      for (let k = p; k < p + c; k++) { w = Math.min(w, lon[k]); e = Math.max(e, lon[k]); s = Math.min(s, lat[k]); t = Math.max(t, lat[k]); }
      if (e >= west && w <= east && t >= south && s <= north) {
        let [ax, ay] = [Math.round(px(lon[p])), Math.round(py(lat[p]))];
        d += `M${ax} ${ay}`;
        for (let k = p + 1; k < p + c; k++) {
          const bx = Math.round(px(lon[k])), by = Math.round(py(lat[k]));
          // Closer together than about a pixel makes no difference.
          if (k < p + c - 1 && Math.abs(bx - ax) + Math.abs(by - ay) < 5) continue;
          d += `l${bx - ax} ${by - ay}`;
          [ax, ay] = [bx, by];
        }
      }
      p += c;
    }
    paths[surface === GRAVEL ? "gravel" : "other"] += d;
  }
  const width = [4.4, 5, 6, 7.5][z - SMALL_FROM];
  const draw = (k: keyof typeof paths) => (paths[k] ? `<path d="${paths[k]}" stroke="${COLOUR[k]}"/>` : "");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 ${SIZE} ${SIZE}"><g fill="none" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" opacity=".85">${draw("other")}${draw("gravel")}</g></svg>`;
}
