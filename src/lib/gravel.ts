import type { FuelPlan } from "./types";
import type { Units } from "./units";

/** Gravel road on a day (Jesse, Dec 27), for the screens. How it is found: lib/surface.ts. */
/** From and to in km from the start, and how many km of that are really this kind: a short bit of other road doesn't break a stretch. */
export type Part = [number, number, number];
export type Told = { id: number; at: [number, number]; surface: "tar" | "gravel" };
/** `told`: the rider's own answers about this road. `sig`: which answers of riders were counted. */
export type Surface = { v: number; sig: string; gravel: Part[]; unknown: Part[]; told: Told[] };
/** A rider's answer to "What is this road like?" about the road along `line`. */
export type Fix = { id: number; surface: "tar" | "gravel"; line: [number, number][]; mine: boolean };

/** Change it when the data or the way of measuring changes: every saved day is then measured once more when it is opened. */
export const SURFACE_V = 1;
/** Africa south of the equator, as in scripts/roads/build.py: [west, south, east, north]. */
export const AREA = [8, -35, 51, 0] as const;
/** Only a road that lies in the area as a whole: a day that is half known would look like tar for the other half. */
export const inArea = (line: [number, number][]) => line.length > 1 && line.every(([lat, lon]) => lon > AREA[0] && lat > AREA[1] && lon < AREA[2] && lat < AREA[3]);

/** Whether an answer can be about this road: some point of it lies within about 2 km of the road, also on the stored line with a point per km. */
export const touches = (f: Pick<Fix, "line">, line: [number, number][]) =>
  f.line.some((p, i) => i % 10 === 0 && line.some((q) => Math.abs(p[0] - q[0]) < 0.018 && Math.abs(p[1] - q[1]) < 0.02));
export const fixSig = (fixes: Pick<Fix, "id">[]) => fixes.map((f) => f.id).sort((a, b) => a - b).join(".");

/** A saved plan whose surface has to be looked up: never done, done another way, or riders have told more (or less) about the road since. */
export function lookAgain(f: Pick<FuelPlan, "line" | "surface"> | null | undefined, fixes: Fix[]): boolean {
  if (!f?.line || !inArea(f.line)) return false;
  return !f.surface || f.surface.v !== SURFACE_V || f.surface.sig !== fixSig(fixes.filter((x) => touches(x, f.line)));
}

/** The same for the shorter road that the rider can still choose. */
export function lookAtShorter(f: FuelPlan | null | undefined, fixes: Fix[]): boolean {
  const a = f?.route_alt;
  return !!a?.other && !a.decided && lookAgain({ line: a.other, surface: a.surface }, fixes);
}

/** Several days' roads as one, each starting `at` this many km. */
export function joinSurfaces(all: (Surface | null | undefined)[], at: number[]): Surface {
  const move = (k: "gravel" | "unknown") => all.flatMap((s, i) => (s?.[k] ?? []).map(([a, b, km]): Part => [a + at[i], b + at[i], km]));
  return { v: SURFACE_V, sig: "", gravel: move("gravel"), unknown: move("unknown"), told: [] };
}

const sum = (p: Part[]) => p.reduce((a, x) => a + x[2], 0);
export const gravelKm = (s: Surface | null | undefined) => (s ? sum(s.gravel) : 0);
export const unknownKm = (s: Surface | null | undefined) => (s ? sum(s.unknown) : 0);

/** "226 km in 2 stretches, and 16 km with an unknown surface". */
export function gravelText(s: Surface, u: Units): string {
  const g = gravelKm(s), x = unknownKm(s), n = s.gravel.length;
  const a = g ? `${u.d(g)} in ${n === 1 ? "one stretch" : `${n} stretches`}` : "";
  return a && x ? `${a}, and ${u.d(x)} with an unknown surface` : a || (x ? `${u.d(x)} with an unknown surface` : "None left after your answer");
}
/** Gravel on the shorter one of a day's two roads: km that the app knows of, and whether (some of) its surface isn't known. */
export function shorterGravel(f: FuelPlan): { gravel: number; unknown: number; all: boolean } {
  const a = f.route_alt!, s = a.chosen === "short" ? f.surface : a.surface;
  if (!s) return { gravel: 0, unknown: a.short_km, all: true };
  const unknown = Math.round(unknownKm(s));
  return { gravel: Math.round(gravelKm(s)), unknown, all: unknown > a.short_km * 0.9 };
}
/**
 * What to know about the shorter road (Jesse, Dec 25 and 29): gravel only where the app knows there is some, and where it doesn't know the
 * surface it says so. `road`: what the text calls it.
 */
export function shorterText(f: FuelPlan, u: Units, road = "the shorter road"): string {
  const a = f.route_alt!, { gravel, unknown, all } = shorterGravel(f), border = a.short_border ?? a.kind !== "shorter";
  return [
    gravel && `About ${u.d(gravel)} of ${road} is gravel or dirt road.`,
    all ? "The road surface here isn't known, so check it before you go." : unknown && `The surface of ${gravel ? "another " : ""}${u.d(unknown)}${gravel ? "" : ` of ${road}`} isn't known, so check it before you go.`,
    border && `${road[0].toUpperCase()}${road.slice(1)} may use a smaller border post.`,
  ].filter(Boolean).join(" ");
}

/** "From 97 to 251 km"; "Between" when there is other road in it. */
export const partText = ([a, b, km]: [number, number, number?], u: Units) => (km !== undefined && km < b - a - 1 && u.n(a) !== u.n(b) ? `Between ${u.span(a, b, "and")}` : u.part(a, b));

/** Beside every list of gravel road (Jesse, Dec 27). */
export const SURFACE_NOTE = "Road surfaces come from outside map data and may be wrong. Check locally before you ride.";
export const SURFACE_CREDIT = "Overture Maps Foundation";

/** The zooms at which a full-screen map draws small roads itself (lib/smallRoads.ts): closer in the map service's pictures have them, further out they are one tangle. */
export const SMALL_FROM = 9, SMALL_TO = 12;
export const SMALL_COLOUR = { gravel: "#9a5b1f", other: "#5b6470" };
