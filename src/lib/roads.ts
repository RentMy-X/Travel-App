import { inArea } from "./gravel";
import type { Leg, RoadLike } from "./types";

/** Which roads a rider likes (Jesse, Dec 27), for a trip or for one day. How the road is found: lib/finder.ts. */
export const ROADS: Record<RoadLike, string> = { usual: "The usual road", tar: "Mostly tar", gravel: "Mostly gravel" };
export const isRoad = (r: unknown): r is RoadLike => typeof r === "string" && r in ROADS;

/** The roads of a day: its own choice, or the trip's. */
export const roadLike = (trip: { road_pref?: string | null }, leg?: { road_pref?: RoadLike | null }): RoadLike => leg?.road_pref ?? (trip.road_pref as RoadLike | null | undefined) ?? "usual";
/** For planning: null is the usual road. */
export const wanted = (r: RoadLike) => (r === "usual" ? null : r);
/** "Currently mostly gravel". */
export const currentRoad = (r: RoadLike) => `Currently ${ROADS[r][0].toLowerCase()}${ROADS[r].slice(1)}`;
/** A riding day in the part of the world where the app can look for roads itself. */
export const canChoose = (l: Pick<Leg, "from_place" | "via" | "to_place">) => inArea([l.from_place, ...l.via, l.to_place].map((p): [number, number] => [p.lat, p.lon]));
/** A road for a day on the screen "Tar or gravel?". `same`: no other road than the usual one. `over`: what the rider's limit says about it. */
export type RoadChoice = { road: RoadLike; km: number; gravel: number; unknown: number; hours: string; over: string; park: number; same: boolean };
