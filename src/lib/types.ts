import type { Pace } from "./limits";
import type { Surface } from "./gravel";
import type { Level } from "./levels";

/** How long the rider stops in a town without sleeping there. */
export type Visit = "2h" | "half";
/** `visit` and `go` are only used on the places along a day, and `visit` on where it starts (a visit before leaving). `go`: the rider doesn't want to sleep there, even though the visit is late. `back`: the rider wants to pass here, also when the trip has been there before (lib/newTowns.ts passedAgain). */
export type Place = { name: string; lat: number; lon: number; visit?: Visit; go?: boolean; back?: boolean;
  /** On the way because the app chose a scenic road, not because the rider asked for it (lib/scenicRoads.ts). */
  scenic?: boolean;
  /** On a long side road (lib/sideRoad.ts): "go", the rider wants to ride there anyway; "past", this is its turn-off, and the day stays on the main road. */
  side?: "go" | "past";
  /** Only where a ride starts: how many km and days longer its scenic road is than the direct one (`km` null: not known, a day of it takes the direct road), or that the rider wants the direct one. */
  ride?: { km: number | null; days: number } | "direct" };
export type Mode = "air" | "car" | "motorcycle" | "moto_support";
export type TripMode = Mode | "mixed";
export type Direction = "return" | "sameday" | "circular" | "oneway";

export const MODE_LABEL: Record<TripMode, string> = {
  air: "Air",
  car: "Vehicle / car",
  motorcycle: "Motorcycle",
  moto_support: "Motorcycle + support vehicle",
  mixed: "Mixed (per leg)",
};

export const DIRECTION_LABEL: Record<Direction, string> = {
  return: "There & back, different days",
  sameday: "There & back, same day",
  circular: "Circular / multiple stops",
  oneway: "One-way",
};

export const LOCATION_LABEL = { bag: "Bag", bike: "On the bike", vehicle: "Support vehicle" } as const;
export type Location = keyof typeof LOCATION_LABEL;

export type Vehicle = { id: number; name: string; kind: "car" | "motorcycle"; refuel_km: number; max_km: number; active: boolean; max_day_km: number | null; icon: string; icon_color: string };

export type Trip = {
  id: number; name: string; kind: string; direction: Direction; mode: TripMode;
  start_date: string; end_date: string; activities: string[]; status: "planning" | "reviewed";
  review_notes: string | null; created_at: string;
  /** Versions (Reset): the first trip of the family, and this version's number. */
  family_id?: number | null; version?: number;
  /** New-trip options (Dec 25). Older trips have no pace (full limit) and no camping answer. */
  pace?: Pace | null; is_group?: boolean; camping?: boolean | null; month?: number | null;
  /** With pace "own": the rider's own most km a day. */
  own_km?: number | null;
  /** The roads the rider likes; null: the usual ones. */
  road_pref?: "tar" | "gravel" | null;
  /** On a trip in a group: the lowest level on gravel in the group. Null: not given, the rider's own counts. */
  group_level?: Level | null;
  /** Still true while the app is choosing the overnight towns. */
  suggest_stops?: boolean;
  /** The daily limit the app chose the towns for, or the rider last kept them for. Null: the app chose none. */
  towns_km?: number | null;
  /** Only when towns_km is null: the limit before a change to a bigger one, until "New towns?" is answered. */
  towns_from?: number | null;
  /** Uses the packing list of Dec 26; false on trips that were being packed for before it. */
  new_list?: boolean;
  /** The departure day the morning reminder was answered for. */
  morning_done?: string | null;
};

/** Which roads: the usual ones, mostly tar or mostly gravel. */
export type RoadLike = "usual" | "tar" | "gravel";

export type Leg = {
  id: number; trip_id: number; seq: number; day: string; mode: Mode;
  vehicle_id: number | null; support_vehicle_id: number | null;
  from_place: Place; to_place: Place; via: Place[];
  /** fuel_at null with a plan: the plan still shows, but a fuel tip means it has to be worked out again (lib/tips.ts needsPlan). */
  fuel: FuelPlan | null; fuel_at: string | null; over_ok_km: number | null; fuel_error: string | null;
  /** Last wind check (see lib/wind.ts), only for days in the next few days. */
  wind?: unknown;
  /** "keep": the rider took back the lower limit for twisty road, for the route length it was for ("accept" is from before Dec 26, and no longer needed). */
  twisty_choice?: "accept" | "keep" | null; twisty_for?: number | null;
  /** The rider accepted this short day: the place it ended then (lib/tripSteps.ts endKey). */
  short_ok?: string | null;
  /** The roads for this day, when that is something else than for the trip (lib/roads.ts). */
  road_pref?: RoadLike | null;
  /** The rider's own most km for this day only (Jesse, Dec 27). */
  own_km?: number | null;
  /** Time for breaks the rider planned on this day, in minutes (lib/breaks.ts). */
  break_min?: number | null;
};

export type Stay = { id: number; trip_id: number; seq: number; place: Place; check_in: string; check_out: string; accommodation: string | null; added: boolean; keep: boolean;
  /** The rider has to be here on exactly these days (lib/fixedDays.ts). */
  fixed: boolean };

export type WeatherDay = {
  day: string; place: string; tmin: number | null; tmax: number | null; precip_mm: number | null;
  rain_chance: number | null; wind_ms: number | null; symbol: string | null; source: "forecast" | "seasonal"; fetched_at: string;
};

/** A place on the way at the end of a long side road: how many km in, where the road turns off, and the day's road when it stays on the main one (a point every few km). */
export type SideRoad = { place: { name: string; lat: number; lon: number }; km: number; turn: [number, number];
  line: [number, number][]; route_km: number; ride_min?: number; tar_kmh?: number | null; twisty_km?: number; twisty_at?: [number, number][]; surface?: Surface | null };
export type FuelStop = { km: number; name: string; lat: number; lon: number; offset_m: number; gap_km: number; warn?: string; off_route?: boolean; pinned?: boolean; brand?: string; for_next_day?: boolean;
  /** Fill up here: the next fuel is this many km further, more than the app normally plans in this country. */
  long_km?: number };
export type FuelPlan = {
  /** The map service's own riding time, without ferries; missing on plans made before Dec 26. For the rider: lib/hours.ts. */
  ride_min?: number;
  /** On our own road (lib/finder.ts): km an hour on its tar, slower through towns. Null when it has no tar or can't be told; missing on plans made before Dec 28. */
  tar_kmh?: number | null;
  route_km: number; vehicle: string; refuel_km: number; max_km: number;
  /** Fuel found within ~5 km of the day's end (null = the lookup failed; missing = old plan); the note when there is none. */
  dest_fuel?: boolean | null; dest_note?: string;
  /**
   * No fuel at the day's end: the closest Refueling Point within 15 km by road (lib/nearFuel.ts), null when there is none or the lookup failed, missing on
   * plans made before Jan 2 2027. `fill`: the rider is to fill up there, so the next day starts from it.
   */
  dest_near?: { name: string; lat: number; lon: number; km: number; fill?: boolean } | null;
  /** Refuel distance in countries where stops are planned closer together (lib/limits.ts closerKm), 0 when the day goes through none, missing on older plans; `start_long_km` is long_km for the start. */
  closer_km?: number; start_long_km?: number;
  /** Km already on the tank when the day started, because the night's stop had no fuel. */
  start_used?: number;
  /** Where the rider filled up instead, close to the night's stop (dest_near of the day before). */
  start_near?: string;
  /** The long side roads of the day, empty when there are none; missing on plans made before Dec 29. */
  side?: SideRoad[];
  stops: FuelStop[]; final_gap_km: number; warnings: string[]; line: [number, number][];
  /** Set when a second map service gave a much shorter route than the usual one (see fuel.ts route). */
  route_note?: string;
  /** Two routes found (shorter and rougher vs the usual longer one): which one the plan uses, and whether the rider chose. */
  /** A ferry on the usual route (Jesse, Dec 24): its km at sea and sailing time, riding km with it, the road route's km. */
  ferry?: { sea_km: number; sail_min: number; text?: string; ride_km: number; road_km?: number; only: boolean; chosen: "ferry" | "road"; decided: boolean;
    /** Short and often (fuel.ts ferryOf): no question about its time. `unsure`: the backup map service gave the route, and can't tell whether there is a road around. */
    quick?: boolean; unsure?: boolean;
    /** The ferry route's line, for the map while the rider still has to choose. */
    other?: [number, number][] };
  route_alt?: { short_km: number; long_km: number; chosen: "short" | "long"; decided: boolean;
    /** "shorter": a clearly shorter road than the quickest one (towns where each runs), not a long way round. */
    kind?: "shorter"; short_via?: string[]; long_via?: string[]; short_border?: boolean;
    /** The line of the road the plan does not use, for the map while the rider still has to choose. */
    other?: [number, number][];
    /** Gravel on the shorter road, while the rider still has to choose. Null outside the area of the data (gravel.ts inArea). */
    surface?: Surface | null };
  /**
   * The rider wants mostly tar or mostly gravel (Jesse, Dec 27; fuel.ts liked). `found`: false when the app could not look for such a road.
   * `guide`: this is another road than the usual one, and these spots keep Google Maps on it. `park_km`: on small roads in a national park.
   */
  pref?: { want: "tar" | "gravel"; found: boolean; guide?: [number, number][]; park_km?: number };
  /** A day with the rider's own maximum, on a road that stays off motorways (fuel.ts calmer). `guide`: as for `pref`. */
  calm?: { guide: [number, number][] };
  /** Km of twisty road (see fuel.ts twisty); missing on plans made before Dec 23. */
  twisty_km?: number;
  /** The longer twisty parts, from and to in km from the start; missing on plans made before Dec 26 (looked up by the day screen). */
  twisty_at?: [number, number][];
  /** Gravel road and road with an unknown surface (lib/gravel.ts); missing on plans made before Dec 27, null where the app has no data. */
  surface?: Surface | null;
  /** How it was measured (TWISTY_V in twisty.ts). */
  twisty_v?: number;
};

export type TripItem = {
  id: number; trip_id: number; item_id: number | null; rule_id: number | null; name: string; category: string;
  qty: number; location: Location; source: "list" | "clothing" | "added" | "forgot"; packed: boolean; unused: boolean;
  /** Group trips: shared gear, and whether someone else carries it (then it isn't part of the rider's own packing). */
  shared?: boolean; other_carries?: boolean;
  /** Reminder on the morning of departure, and whether it was ticked there. */
  important: boolean; checked: boolean;
  /** Hidden on this trip; taken_off: by the rider, so it doesn't come back by itself. */
  removed: boolean; taken_off: boolean;
  times_packed?: number | null; times_unused?: number | null; default_id?: number | null;
  /** Clothing: the amount was set by hand. */ qty_manual?: boolean;
};

export type ClothingRule = {
  id: number; name: string; days_per_item: number | null; fixed: number; min_qty: number; max_qty: number | null;
  /** The weather. "activity" is from before the activities stood apart (lib/packing.ts ruleActivities). */
  cond: "always" | "cold" | "hot" | "rain" | "activity" | "kind" | "mode"; cond_value: string | null; sort: number; active: boolean;
  /** Packed when at least one of these is planned; empty: whatever is planned. */ activities: string[];
  /** The heading it stands under. */ category: string; important: boolean; default_location: Location;
};

/** On which trips an item comes along; all of them have to fit. bike_ok false: only with a support vehicle. */
export type ItemConditions = { activities: string[]; accommodations: string[]; bike_ok: boolean; border: boolean;
  /** The weather it is for; cond_value: °C, or the chance of rain. */ cond: Weather; cond_value: string | null };
export type Weather = "always" | "cold" | "hot" | "rain";
/** An item on the Default list, which every new rider starts with. */
export type DefaultItem = ItemConditions & {
  id: number; name: string; category: string; modes: string[]; qty: number; default_location: Location; important: boolean; sort: number;
};
/** An item on the rider's own list. default_id: it came from the Default list. */
export type PackingItem = DefaultItem & { kinds: string[]; times_packed: number; times_unused: number; active: boolean; default_id: number | null };
