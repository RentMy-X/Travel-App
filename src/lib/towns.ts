import { inflateSync } from "node:zlib";
import raw from "@/data/towns.json";

/**
 * Whether a spot is in a town or city, by how many streets there are around it: src/data/towns.json, Africa south of the equator, made by
 * scripts/roads/towns.py out of Overture Maps (OpenStreetMap data). For the speed on our own roads (lib/finder.ts), where limits apply.
 */
const [WEST, SOUTH, EAST, NORTH] = raw.area, PER = raw.perDegree;
let cells: Set<number> | null = null;

function load(): Set<number> {
  const b = inflateSync(Buffer.from(raw.cells, "base64")), out = new Set<number>();
  for (let i = 0, at = 0; i < b.length;) {
    let v = 0, s = 1, c: number;
    do { c = b[i++]; v += (c & 127) * s; s *= 128; } while (c > 127);
    out.add((at += v));
  }
  return out;
}

export function inTown([lat, lon]: [number, number]): boolean {
  if (lat < SOUTH || lat >= NORTH || lon < WEST || lon >= EAST) return false;
  return (cells ??= load()).has(Math.floor((lat - SOUTH) * PER) * (EAST - WEST) * PER + Math.floor((lon - WEST) * PER));
}
