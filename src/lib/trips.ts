import { METRIC, type Units, unitsFor } from "./units";
import { borderCountries, countryAt } from "./borders";
import { landNear, roadCrosses } from "./worldBorders";
import { amountFor, amountText, CATEGORIES, isWeather, onlyOvernight, orList, planned, ruleActivities, UNCATEGORIZED, weatherDays, weatherText } from "./packing";
import { borderDayKm, HOURS_SLACK, ownMost, paceKm, RIDE_HOURS, STRETCH_KM, twistyCut, twistyKept } from "./limits";
import { rideClock } from "./hours";
import { isLevel, type Level, levelFor } from "./levels";
import { sql } from "./db";
import { daysBetween, isUndated, iso, today } from "./dates";
import { isMunicipality } from "./names";
import { stopTown } from "./cities";
import { geoapifyKey, gTownsAround } from "./geoapify";
import { haversineKm } from "./geo";
import { openSides, SIDE_HOURS } from "./sideRoad";
import { sameTown, visitShare } from "./visits";
import type { ClothingRule, Leg, Mode, PackingItem, Place, SideRoad, Stay, Trip, TripItem, Vehicle, WeatherDay } from "./types";
import { me } from "./riders";
import { fixSavedNames } from "./savedNames";

/**
 * On a trip of more than one day, a stop without a night is not a day of its own: it becomes a via point
 * of that day's ride, so the day's distance and limit checks cover the whole ride. Returns true if anything changed.
 */
async function mergeNoNightStops(tripId: number, legs: Leg[], stays: Stay[]): Promise<boolean> {
  let changed = false;
  for (let i = 0; i < legs.length - 1; i++) {
    const a = legs[i];
    const b = legs[i + 1];
    if (a.day !== b.day || a.to_place.name !== b.from_place.name) continue;
    if (stays.some((s) => s.check_in === a.day && s.place.name === a.to_place.name)) continue;
    const via = [...a.via, a.to_place, ...b.via];
    await sql.begin(async (tx) => {
      await tx`update travel.legs set to_place = ${tx.json(b.to_place)}, via = ${tx.json(via)}, fuel = null, fuel_at = null, over_ok_km = null, short_ok = null where id = ${a.id}`;
      await tx`delete from travel.legs where id = ${b.id}`;
    });
    legs.splice(i + 1, 1);
    legs[i] = { ...a, to_place: b.to_place, via, fuel: null, fuel_at: null, over_ok_km: null, short_ok: null };
    i--;
    changed = true;
  }
  return changed;
}

/**
 * A "ride" that starts and ends in the same town (and has no via points) is a rest day: remove the ride and
 * join the two stays there into one. The day itself stays in the trip, as a rest day. Returns true if anything changed.
 */
/**
 * Geoapify sometimes gave a municipality instead of a town ("Ubuntu Local Municipality", Dec 22). Put the nearest real town
 * in its place on every day and stay, and re-plan days whose fuel stops carry such names. Returns true if anything changed.
 */
async function repairMunicipalNames(tripId: number, legs: Leg[], stays: Stay[]): Promise<boolean> {
  const bad = new Map<string, Place>();
  for (const l of legs) for (const p of [l.from_place, l.to_place, ...l.via]) if (isMunicipality(p.name)) bad.set(p.name, p);
  const badFuel = legs.filter((l) => l.fuel?.stops.some((s) => isMunicipality(s.name)));
  if (!bad.size && !badFuel.length) return false;
  if (!geoapifyKey()) return false;
  const fixed = new Map<string, Place>();
  for (const [name, p] of bad) {
    try {
      // A municipality's point can lie far from its towns: look up to 80 km out, bigger towns first.
      // A place within 15 km (even a small one, like Three Sisters for Ubuntu) is what riders know the spot as.
      const all = await gTownsAround(p.lat, p.lon, 80000);
      const close = all.filter((t) => haversineKm([p.lat, p.lon], [t.lat, t.lon]) <= 15);
      const towns = close.length ? close : all.some((t) => t.big) ? all.filter((t) => t.big) : all;
      const t = towns.sort((a, b) => haversineKm([p.lat, p.lon], [a.lat, a.lon]) - haversineKm([p.lat, p.lon], [b.lat, b.lon]))[0];
      // Never keep a municipality name (Jesse, Dec 22): with no town known at all, call it what it is.
      fixed.set(name, t ? { ...p, name: t.name, lat: t.lat, lon: t.lon } : { ...p, name: "Stop (no town nearby)" });
    } catch { /* try again next time the trip opens */ }
  }
  const fix = (p: Place) => fixed.get(p.name) ?? p;
  const touched = legs.filter((l) => badFuel.includes(l) || [l.from_place, l.to_place, ...l.via].some((p) => fixed.has(p.name)));
  if (!touched.length) return false;
  await sql.begin(async (tx) => {
    for (const l of touched) {
      // The day's ends moved to the real town, or its fuel stops had municipality names: plan it again.
      await tx`update travel.legs set from_place = ${tx.json(fix(l.from_place))}, to_place = ${tx.json(fix(l.to_place))}, via = ${tx.json(l.via.map(fix))},
        fuel = null, fuel_error = null where id = ${l.id} and trip_id = ${tripId}`;
    }
    for (const s of stays) if (fixed.has(s.place.name)) await tx`update travel.stays set place = ${tx.json(fix(s.place))} where id = ${s.id}`;
  });
  for (const l of touched) { l.from_place = fix(l.from_place); l.to_place = fix(l.to_place); l.via = l.via.map(fix); l.fuel = null; l.fuel_error = null; }
  for (const s of stays) s.place = fix(s.place);
  return true;
}

/** A ride from a town to that same town, with a night there before and after it, is no ride: it becomes one longer stay. */
async function sameTownToRestDay(tripId: number, legs: Leg[], stays: Stay[]): Promise<boolean> {
  let changed = false;
  for (const l of [...legs]) {
    if (!(l.from_place.name === l.to_place.name || sameTown(l.from_place, l.to_place)) || l.via.length) continue;
    const before = stays.find((x) => x.check_out === l.day && x.place.name === l.from_place.name);
    const after = stays.find((x) => x.check_in === l.day && x.place.name === l.to_place.name);
    if (!before || !after) continue;
    const arrive = legs.filter((x) => x.day <= before.check_in && x.to_place.name === before.place.name).pop();
    await sql.begin(async (tx) => {
      await tx`delete from travel.legs where id = ${l.id}`;
      await tx`update travel.stays set place = ${tx.json(after.place)}, check_out = ${after.check_out}, fixed = ${before.fixed || after.fixed} where id = ${before.id}`;
      if (arrive) await tx`update travel.legs set to_place = ${tx.json(after.place)} where id = ${arrive.id}`;
      await tx`delete from travel.stays where id = ${after.id}`;
      await tx`update travel.legs x set seq = o.n from (
        select id, row_number() over (order by seq) - 1 as n from travel.legs where trip_id = ${tripId}) o where x.id = o.id`;
      await tx`update travel.stays x set seq = o.n from (
        select id, row_number() over (order by check_in, id) - 1 as n from travel.stays where trip_id = ${tripId}) o where x.id = o.id`;
    });
    legs.splice(legs.indexOf(l), 1);
    if (arrive) arrive.to_place = after.place; // the next ride starts from the town under that name
    before.place = after.place;
    before.check_out = after.check_out;
    before.fixed ||= after.fixed;
    stays.splice(stays.indexOf(after), 1);
    changed = true;
  }
  return changed;
}

export async function loadTrip(id: number) {
  await fixSavedNames();
  const [trip] = await sql<Trip[]>`select * from travel.trips where id = ${id} and rider_id = ${await me()}`;
  if (!trip) return null;
  trip.start_date = iso(trip.start_date);
  trip.end_date = iso(trip.end_date);
  const legs = (await sql<Leg[]>`select * from travel.legs where trip_id = ${id} order by seq`).map((l) => ({ ...l, day: iso(l.day) }));
  const stays = (await sql<Stay[]>`select * from travel.stays where trip_id = ${id} order by seq`).map((s) => ({
    ...s,
    check_in: iso(s.check_in),
    check_out: iso(s.check_out),
  }));
  for (const l of legs) for (const s of l.fuel?.stops ?? []) s.name = stopTown(s); // plans saved before suburbs went by their city
  await repairMunicipalNames(id, legs, stays);
  if (trip.start_date !== trip.end_date) {
    await mergeNoNightStops(id, legs, stays);
    await sameTownToRestDay(id, legs, stays);
  }
  return { trip, legs, stays };
}

export async function vehicles(): Promise<Vehicle[]> {
  return sql<Vehicle[]>`select * from travel.vehicles where rider_id = ${await me()} order by active desc, kind, name`;
}

/** The bike that new trips start with, if the rider chose one (Jesse, Dec 30). A hidden bike is never the default. */
export async function defaultBikeId(): Promise<string | null> {
  const [r] = await sql<{ id: string }[]>`select v.id::text as id from travel.settings s join travel.vehicles v on v.id::text = s.value and v.rider_id = s.rider_id
    where s.rider_id = ${await me()} and s.key = 'default_bike' and v.active and v.kind = 'motorcycle'`;
  return r?.id ?? null;
}

export async function options(type: "kind" | "activity" | "accommodation"): Promise<string[]> {
  const rows = await sql<{ value: string }[]>`select value from travel.options where rider_id = ${await me()} and type = ${type} order by sort, value`;
  return rows.map((r) => r.value);
}

/** For each activity: what removing it does to the rider's own items and clothing, to say so before it happens. */
export async function activityNotes(): Promise<Record<string, string>> {
  const items = await sql<{ name: string; activities: string[] }[]>`select name, activities from travel.packing_items where rider_id = ${await me()} and active and cardinality(activities) = 1 order by name`;
  const rules = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${await me()} and active order by name`;
  const names: Record<string, string[]> = {};
  for (const r of [...items, ...rules.map((r) => ({ name: r.name, activities: ruleActivities(r) }))]) if (r.activities.length === 1) (names[r.activities[0]] ??= []).push(r.name);
  return Object.fromEntries(Object.entries(names).map(([a, n]) => {
    const said = n.length > 3 ? `${n.slice(0, 2).join(", ")} and ${n.length - 2} more items` : n.length > 1 ? `${n.slice(0, -1).join(", ")} and ${n.at(-1)}` : n[0];
    return [a, `${said} ${n.length > 1 ? "go" : "goes"} to ${UNCATEGORIZED}. You pack ${n.length > 1 ? "them" : "it"} whatever you plan, until you choose again.`];
  }));
}

/** The packing list's groups: the app's own first, then any the rider added. */
export async function categories(): Promise<string[]> {
  const rows = await sql<{ c: string }[]>`
    select distinct category as c from travel.packing_items where rider_id = ${await me()} and active
    union select distinct category from travel.clothing_rules where rider_id = ${await me()} and active
    union select distinct category from travel.default_items order by 1`;
  return [...CATEGORIES, ...rows.map((r) => r.c).filter((c) => !CATEGORIES.includes(c))];
}

/** Reuse an existing category's spelling when only the case differs. */
export async function normaliseCategory(c: string): Promise<string> {
  c = c.trim() || "Shoes and extras";
  const hit = (await categories()).find((x) => x.toLowerCase() === c.toLowerCase());
  return hit ?? c;
}

/** Clothing is packed for at most this many days; longer trips assume laundry. */
export async function laundryDays(): Promise<number> {
  const [r] = await sql<{ value: string }[]>`select value from travel.settings where rider_id = ${await me()} and key = 'laundry_days'`;
  const n = Number(r?.value);
  return Number.isFinite(n) && n > 0 ? n : 7;
}

/**
 * Daily limit for each day of a trip: the bike's own limit, else the general one.
 * Returns a function from a day (leg) to its limit, plus the bike's name and id when the limit is the bike's.
 */
export type DayLimit = {
  km: number; bike: { id: number; name: string } | null; border?: string[]; fullKm?: number; leisurely?: boolean;
  /** Leisurely trips: the limit this day would have at the bike's normal pace. `longer`: the rider chose that for this day, so `km` is that limit; `auto`: it is only a little over (STRETCH_KM), which needs no choice. */
  longKm?: number; longer?: { leisurelyKm: number; auto?: boolean };
  /** The rider's own maximum, for the trip or for this day. When it is what counts, nothing else is taken off `km`, and `longKm` is what the bike could do. */
  own?: number;
  /** Ferry day: the rider's answer on how much of the day it takes (null = not answered), and the limit before it. */
  ferry?: { time: "2h" | "half" | "most" | "unknown" | null; beforeKm: number };
  /** Visits to towns along the day: the limit without any time off (baseKm), before and after they are taken off. */
  visits?: { baseKm: number; beforeKm: number; afterKm: number };
  /** Twisty day: its share of twisty road, what comes off for it, the limit with and without that, and whether the rider took it back (then km is beforeKm). */
  twisty?: { share: number; off: number; lowKm: number; beforeKm: number; kept: boolean };
  /** The rider's most riding hours a day, before anything comes off. */
  maxHours: number;
  /**
   * Riding hours (lib/hours.ts), for a day with a road: the day's own, and the most it can have (less with a ferry or visits). `km`: how far
   * those hours go on this road. `binds`: they run out before the km do, so `km` above is that distance. `byKm`: the limit in km alone.
   */
  hours?: { total: number; max: number; km: number; binds: boolean; byKm: DayLimit;
    /** A place on the way at the end of a long side road (lib/sideRoad.ts), with the riding hours it adds; `total` and `route_km` are the day without it. */
    side?: { place: SideRoad["place"]; km: number; extra: number; total: number; route_km: number } };
};
/** A day's limit with the rider's own maximum: the lower of the two (lib/limits.ts). The border stays, because the screens name it. */
function ownLimit(full: DayLimit, own: number): DayLimit {
  if (full.km <= own) return { ...full, own, longKm: full.km };
  return { km: own, own, longKm: full.km, bike: full.bike, maxHours: full.maxHours, border: full.border, fullKm: full.fullKm, ferry: full.ferry,
    ...(full.hours ? { hours: { ...full.hours, binds: false, byKm: ownLimit(full.hours.byKm, own) } } : {}) };
}
type LimitLeg = { own_km?: number | null; from_place?: Place; via?: Place[]; vehicle_id: number | null; trip_id?: number | string; mode?: string; fuel?: { line?: [number, number][]; route_km?: number; ride_min?: number; tar_kmh?: number | null; twisty_km?: number; twisty_at?: [number, number][]; ferry?: { chosen: string }; side?: SideRoad[] } | null; twisty_choice?: string | null; twisty_for?: number | null;
  ferry_time?: string | null; ferry_time_for?: number | null; over_ok_km?: number | null };
export async function dayLimits(): Promise<(leg: LimitLeg, newRoad?: boolean) => DayLimit> {
  const general = await maxDayKm(), maxHours = await maxRideHours();
  const bikes = await sql<{ id: number; name: string; max_day_km: number | null }[]>`
    select id, name, max_day_km from travel.vehicles where rider_id = ${await me()} and kind = 'motorcycle'`;
  // Leisurely trips: a share of the bike's limit, before anything else is taken off.
  const slow = new Set((await sql<{ id: number }[]>`select id from travel.trips where rider_id = ${await me()} and pace = 'leisurely'`).map((r) => String(r.id)));
  const owns = new Map((await sql<{ id: number; own_km: number }[]>`select id, own_km from travel.trips where rider_id = ${await me()} and pace = 'own'`).map((r) => [String(r.id), r.own_km]));
  const levelOf = await ridingLevels();
  const borders = new Map<unknown, string[] | null>();
  /** Km or hours, whichever runs out first. A border and twisty road come off the km only: the hours are for riding, and a slow road already takes more of them. */
  const at = (leg: LimitLeg, leisurely: boolean): DayLimit => {
    const lim = inKm(leg, leisurely), f = leg.fuel;
    if (leg.mode === "air" || leg.mode === "car" || !f?.line?.length || !f.route_km) return lim;
    const level = levelOf(leg.trip_id), total = rideClock({ ...f, line: f.line, route_km: f.route_km }, level).total;
    const side = openSides(leg).map((s) => { const on = rideClock(s, level).total; return { place: s.place, km: s.km, extra: total - on, total: on, route_km: s.route_km }; })
      .filter((s) => s.extra >= SIDE_HOURS).sort((a, b) => b.extra - a.extra)[0];
    const ferry = lim.ferry?.time === "2h" ? 0.75 : lim.ferry?.time === "half" ? 0.5 : 1;
    const off = leg.from_place ? visitShare({ from: leg.from_place, via: leg.via ?? [] }) : 0;
    const max = Math.max(1, maxHours * (ferry - off));
    const km = Math.max(50, Math.round((f.route_km * max) / total)), inTime = total <= max + HOURS_SLACK;
    const binds = km < lim.km && !(inTime && lim.km <= f.route_km);
    const hours = { total, max, km, binds, byKm: lim, ...(side ? { side } : {}) };
    if (!binds) return { ...lim, hours };
    const tw = lim.twisty && lim.twisty.lowKm < km ? { ...lim.twisty, beforeKm: Math.min(lim.twisty.beforeKm, km) } : undefined;
    return { ...lim, km: inTime ? Math.max(km, Math.min(lim.km, f.route_km)) : km, twisty: tw, hours };
  };
  const inKm = (leg: LimitLeg, leisurely: boolean): DayLimit => {
    const b = bikes.find((x) => String(x.id) === String(leg.vehicle_id) && x.max_day_km);
    const pace = leisurely ? "leisurely" : null;
    const base: DayLimit = { ...(b ? { km: paceKm(b.max_day_km!, pace), bike: { id: b.id, name: b.name } } : { km: paceKm(general, pace), bike: null }), leisurely, maxHours };
    // A day that crosses a border (Africa) is shorter, for time lost at the border post: borderDayKm.
    const line = leg.mode === "air" ? null : leg.fuel?.line;
    // Visits come off together with a ferry, because both take a part of the same day: border, ferry and visits, twisty.
    const off = leg.mode === "air" || !leg.from_place ? 0 : visitShare({ from: leg.from_place, via: leg.via ?? [] });
    const visited = (l: DayLimit, baseKm: number): DayLimit => {
      if (!off) return l;
      const afterKm = Math.max(50, Math.round(l.km - baseKm * off));
      return { ...l, km: afterKm, visits: { baseKm, beforeKm: l.km, afterKm } };
    };
    if (!line?.length) return visited(base, base.km);
    if (!borders.has(line)) borders.set(line, borderCountries(line));
    const border = borders.get(line);
    let lim: DayLimit = border ? { ...base, km: borderDayKm(base.km, border), border, fullKm: base.km } : base;
    const baseKm = lim.km;
    // Ferry day (Jesse, Dec 24): the rider says how much of the day the ferry takes, waiting included. After the
    // border deduction, before the twisty one. Only for the route the answer was given for.
    if (leg.fuel?.ferry?.chosen === "ferry") {
      const t = leg.ferry_time_for != null && Number(leg.ferry_time_for) === leg.fuel.route_km ? leg.ferry_time ?? null : null;
      const share = t === "2h" ? 0.75 : t === "half" ? 0.5 : 1;
      lim = { ...lim, km: Math.round(lim.km * share), ferry: { time: (["2h", "half", "most", "unknown"] as const).find((x) => x === t) ?? null, beforeKm: lim.km } };
    }
    lim = visited(lim, baseKm);
    // Twisty road takes its share off last, unless the rider took that back.
    const tw = leg.mode === "air" || leg.mode === "car" ? null : twistyCut(leg.fuel);
    if (!tw) return lim;
    const kept = twistyKept(leg), lowKm = Math.round(lim.km * (1 - tw.off));
    return { ...lim, km: kept ? lim.km : lowKm, twisty: { ...tw, lowKm, beforeKm: lim.km, kept } };
  };
  // `newRoad`: the limit for planning the day anew, without what was chosen or allowed for the road it has now.
  return (leg, newRoad = false) => {
    const own = leg.mode === "car" || leg.mode === "air" ? undefined : leg.own_km ?? owns.get(String(leg.trip_id));
    if (own) {
      const full = at(leg, false), lim = ownLimit(full, own), km = leg.fuel?.route_km;
      if (newRoad || !km || km <= lim.km || km > full.km) return lim;
      if (km <= ownMost(own)) return { ...lim, km };
      // The rider rides on to a town further away than that, this day only.
      return leg.over_ok_km != null && km <= leg.over_ok_km ? { ...full, own, longer: { leisurelyKm: own } } : lim;
    }
    if (leg.mode === "car" || !slow.has(String(leg.trip_id))) return at(leg, false);
    const calm = at(leg, true), full = at(leg, false), km = leg.fuel?.route_km;
    if (newRoad || !km) return { ...calm, longKm: full.km };
    const most = Math.min(calm.km + STRETCH_KM, full.km);
    if (km > calm.km && km <= most) return { ...calm, km: most, longKm: full.km, longer: { leisurelyKm: calm.km, auto: true } };
    // One longer day on a leisurely trip, if the rider chose it for this road (Jesse, Dec 26): the bike's normal limit counts that day.
    const chosen = leg.over_ok_km != null && km <= leg.over_ok_km && km > calm.km && km <= full.km;
    return chosen ? { ...full, longer: { leisurelyKm: calm.km } } : { ...calm, longKm: full.km };
  };
}

/** A day with the rider's own maximum, of its own or the trip's: it stays off motorways (lib/fuel.ts). */
export const isCalm = (trip: Pick<Trip, "pace">, leg?: { own_km?: number | null }) => trip.pace === "own" || !!leg?.own_km;

/** General daily limit, for days without a motorcycle that has its own. */
/** Air, car-only and mixed trips are switched off for now (Jesse, Dec 2026). One setting brings them back. */
export async function allModesOn(): Promise<boolean> {
  const [r] = await sql<{ value: string }[]>`select value from travel.settings where rider_id = ${await me()} and key = 'all_modes'`;
  return r?.value === "on";
}

export async function maxDayKm(): Promise<number> {
  const [r] = await sql<{ value: string }[]>`select value from travel.settings where rider_id = ${await me()} and key = 'max_day_km'`;
  const n = Number(r?.value);
  return Number.isFinite(n) && n > 0 ? n : 400;
}

/** The rider's most riding hours a day, without stops and borders. */
export async function maxRideHours(): Promise<number> {
  const [r] = await sql<{ value: string }[]>`select value from travel.settings where rider_id = ${await me()} and key = 'max_ride_hours'`;
  const n = Number(r?.value);
  return Number.isFinite(n) && n > 0 ? n : RIDE_HOURS;
}

/** The rider's own level on gravel; `chosen` is false until they set it, and then they count as a beginner. */
export async function riderLevel(): Promise<{ level: Level; chosen: boolean }> {
  const [r] = await sql<{ value: string }[]>`select value from travel.settings where rider_id = ${await me()} and key = 'gravel_level'`;
  return isLevel(r?.value) ? { level: r.value, chosen: true } : { level: "beginner", chosen: false };
}

/** The level each trip is planned for: the rider's own, or the lowest in the group on a trip in a group. */
export async function ridingLevels(): Promise<(tripId?: number | string) => Level> {
  const { level } = await riderLevel();
  const rows = await sql<{ id: number; group_level: Level }[]>`select id, group_level from travel.trips where rider_id = ${await me()} and is_group and group_level is not null`;
  const group = new Map(rows.map((r) => [String(r.id), r.group_level]));
  return (tripId) => levelFor(level, group.get(String(tripId)));
}

/** Whether the rider wants to see where each twisty part and each part with gravel begins and ends in the list of a day. Off until they ask for it. */
export async function listsShown(): Promise<{ bends: boolean; gravel: boolean }> {
  const rows = await sql<{ key: string }[]>`select key from travel.settings where rider_id = ${await me()} and key in ('twisty_list', 'gravel_list') and value = 'on'`;
  const on = (k: string) => rows.some((r) => r.key === k);
  return { bends: on("twisty_list"), gravel: on("gravel_list") };
}

export function tripModes(trip: Trip, legs: Leg[]): Mode[] {
  if (trip.mode !== "mixed") return [trip.mode];
  return [...new Set(legs.map((l) => l.mode))];
}

export function daysAway(trip: Trip): number {
  return daysBetween(trip.start_date, trip.end_date) + 1;
}

export function hasSupport(trip: Trip, legs: Leg[]): boolean {
  return tripModes(trip, legs).includes("moto_support");
}

const overlaps = (cond: string[], values: string[]) => cond.length === 0 || cond.some((c) => values.includes(c));

/** Everything must fit on the bike: motorcycle legs without a car or support vehicle anywhere. */
export function bikeOnly(trip: Trip, legs: Leg[]): boolean {
  const modes = tripModes(trip, legs);
  return modes.includes("motorcycle") && !modes.includes("car") && !modes.includes("moto_support");
}

export function involvesBike(trip: Trip, legs: Leg[]): boolean {
  const modes = tripModes(trip, legs);
  return modes.includes("motorcycle") || modes.includes("moto_support");
}

/** The trip crosses a border, anywhere in the world: seen on the planned roads, or from the towns while a day has no road yet. */
export function crossesBorder(legs: Pick<Leg, "fuel" | "from_place" | "to_place" | "via">[]): boolean {
  return legs.some((l) => {
    const towns = [l.from_place, ...l.via, l.to_place], africa = towns.every((p) => countryAt(p.lat, p.lon));
    if (l.fuel?.line?.length) return africa ? !!borderCountries(l.fuel.line) : roadCrosses(l.fuel.line);
    const lands = towns.map((p) => landNear(p.lat, p.lon)).filter(Boolean); // null: at sea
    return new Set(lands).size > 1;
  });
}

/** Out and home again on the same day, so nobody sleeps anywhere. A one-way ride of one day is not a day trip. */
export function isDayTrip(trip: Trip, legs: Leg[]): boolean {
  if (trip.start_date !== trip.end_date || trip.camping || !legs.length) return false;
  const a = legs[0].from_place, b = legs[legs.length - 1].to_place;
  return Math.abs(a.lat - b.lat) < 0.05 && Math.abs(a.lon - b.lon) < 0.05;
}

/** The weather of a trip as it was last loaded (lib/weather.ts). */
export const savedWeather = async (trip: Pick<Trip, "id" | "start_date" | "end_date">) =>
  sql<WeatherDay[]>`select * from travel.weather_days where trip_id = ${trip.id} and day between ${trip.start_date} and ${trip.end_date} order by day`;

/** Items on the rider's list that fit this trip. What is for certain weather waits until the weather is known (savedWeather). */
export function matchItems(items: PackingItem[], trip: Trip, legs: Leg[], stays: Stay[], weather: WeatherDay[]): PackingItem[] {
  const modes = tripModes(trip, legs);
  const bikeOnlyTrip = bikeOnly(trip, legs);
  const acc = stays.map((s) => s.accommodation).filter((x): x is string => !!x);
  if (trip.camping) acc.push("Camping"); // asked once for the whole trip (Jesse, Dec 25)
  const border = crossesBorder(legs), dayTrip = isDayTrip(trip, legs);
  return items.filter(
    (i) =>
      i.active &&
      (i.bike_ok || !bikeOnlyTrip) &&
      (!i.border || border) &&
      !(dayTrip && onlyOvernight(i.name)) &&
      overlaps(i.modes, modes) &&
      overlaps(i.kinds, [trip.kind]) &&
      planned(i.activities, trip.activities) &&
      (!isWeather(i.cond) || weatherDays(i, weather) > 0) &&
      overlaps(i.accommodations, acc),
  );
}

export function locationFor(defaultLocation: string, support: boolean, bikeOk = true): "bag" | "bike" | "vehicle" {
  if (!support) return "bag";
  return defaultLocation === "bike" && bikeOk ? "bike" : "vehicle";
}

export type ClothingLine = { rule: ClothingRule; qty: number; why: string };

/** Turn clothing rules + weather + trip details into quantities. */
export function clothingFor(
  rules: ClothingRule[], trip: Trip, legs: Leg[], weather: WeatherDay[], laundry = 7, u: Units = unitsFor(METRIC),
): { lines: ClothingLine[]; unknownWeather: boolean } {
  // Clothing follows the weather, so it waits until the trip has dates (Jesse, Dec 25).
  if (isUndated(trip.start_date)) return { lines: [], unknownWeather: true };
  const days = daysAway(trip);
  const modes = tripModes(trip, legs);
  const unknownWeather = weather.length === 0, dayTrip = isDayTrip(trip, legs);
  const lines: ClothingLine[] = [];
  for (const r of rules.filter((x) => x.active).sort((a, b) => a.sort - b.sort)) {
    if (dayTrip && onlyOvernight(r.name)) continue;
    // The weather and the activities both have to fit (Jesse, Dec 31); of several activities one is enough.
    const acts = ruleActivities(r);
    if (!planned(acts, trip.activities)) continue;
    if (r.cond === "kind" && trip.kind !== r.cond_value) continue;
    if (r.cond === "mode" && !modes.includes(r.cond_value as Mode)) continue;
    const hits = isWeather(r.cond) ? weatherDays(r, weather) : days;
    if (!hits) continue;
    const count = Math.min(hits, laundry), on = acts.filter((a) => trip.activities.includes(a));
    let why = isWeather(r.cond) ? `${weatherText(r, u)} on ${hits} day${hits === 1 ? "" : "s"}` : r.cond === "kind" ? `${r.cond_value} trip` : r.days_per_item != null ? amountText(r) : on.length ? "" : "Every trip";
    if (on.length) why = why ? `${why}, for ${orList(on)}` : `For ${orList(on)}`;
    if (hits > laundry && r.days_per_item != null) why += `, you wash every ${laundry} days`;
    const qty = amountFor(r, count);
    if (qty <= 0) continue;
    lines.push({ rule: r, qty, why });
  }
  return { lines, unknownWeather };
}

/**
 * Write clothing lines into the trip's packing list. A packed tick stays, unless more is needed than was packed: then the item is to be packed
 * again. Once the trip is under way, what was packed is what the rider has, so a packed item keeps its amount and its tick.
 */
export async function syncClothing(tripId: number, all: ClothingLine[], support: boolean) {
  // Clothing that the rider also has on the list as an own item is on it once: the rider's own stays (Jesse, Dec 30). Either tick counts.
  const own = await sql<{ n: string }[]>`select distinct lower(name) as n from travel.trip_items where trip_id = ${tripId} and source in ('list', 'added') and not removed`;
  const names = own.map((o) => o.n), lines = all.filter((l) => !names.includes(l.rule.name.toLowerCase()));
  if (lines.length < all.length) await sql.begin(async (tx) => {
    await tx`update travel.trip_items o set packed = true from travel.trip_items c where o.trip_id = ${tripId} and o.source in ('list', 'added') and not o.removed
      and c.trip_id = ${tripId} and c.source = 'clothing' and c.packed and not c.removed and lower(c.name) = lower(o.name)`;
    await tx`delete from travel.trip_items where trip_id = ${tripId} and source = 'clothing' and not removed and lower(name) = any(${names}::text[])`;
  });
  const keep = lines.map((l) => l.rule.id);
  const [trip] = await sql<{ start_date: string }[]>`select start_date::text as start_date from travel.trips where id = ${tripId}`;
  const away = !!trip && trip.start_date < today();
  for (const l of lines) {
    await sql`
      insert into travel.trip_items (trip_id, rule_id, name, category, qty, location, source, sort, important)
      values (${tripId}, ${l.rule.id}, ${l.rule.name}, ${l.rule.category}, ${l.qty}, ${locationFor(l.rule.default_location, support)}, 'clothing', ${l.rule.sort}, ${l.rule.important})
      on conflict (trip_id, rule_id) do update set name = excluded.name, category = excluded.category,
        qty = case when travel.trip_items.qty_manual or (travel.trip_items.packed and ${away}::boolean) then travel.trip_items.qty else excluded.qty end,
        packed = travel.trip_items.packed and (travel.trip_items.qty_manual or ${away}::boolean or excluded.qty <= travel.trip_items.qty),
        checked = travel.trip_items.checked and (travel.trip_items.qty_manual or ${away}::boolean or excluded.qty <= travel.trip_items.qty)`;
  }
  await sql`delete from travel.trip_items where trip_id = ${tripId} and source = 'clothing' and packed = false and not qty_manual and not removed
    and rule_id is not null and not (rule_id = any(${keep}::bigint[]))`;
}

export async function tripItems(tripId: number): Promise<TripItem[]> {
  return sql<TripItem[]>`
    select ti.*, pi.times_packed, pi.times_unused, pi.default_id
    from travel.trip_items ti left join travel.packing_items pi on pi.id = ti.item_id
    where ti.trip_id = ${tripId} and not ti.removed
    order by coalesce(array_position(${CATEGORIES}::text[], ti.category), 99), ti.category, ti.sort, ti.name`;
}

/**
 * An item has one name and one heading, the ones on the rider's own list, on every trip: also where packing has started and on trips that are
 * over (Jesse, Dec 31: the item's screen showed two headings). Ticks, amounts and what else was set on the trip stay.
 */
export async function syncNames(tripId: number) {
  for (const [table, key] of [["travel.packing_items", "item_id"], ["travel.clothing_rules", "rule_id"]] as const)
    await sql`update travel.trip_items t set name = o.name, category = o.category, sort = o.sort from ${sql(table)} o
      where t.trip_id = ${tripId} and o.id = t.${sql(key)} and (t.name, t.category) is distinct from (o.name, o.category)`;
}

/**
 * Keep a trip's packing list in step with the rider's own list, whenever the list or the morning reminder is opened.
 * - A trip that isn't being packed for yet moves to the new list of Dec 26 once. A trip with ticks keeps its list as it is.
 * - Border items come and go with the route, which is only known after the days are planned, and camping gear with the nights.
 * Items the rider added, ticked or took off are left alone.
 */
export async function syncList(trip: Trip, legs: Leg[], stays: Stay[]) {
  await syncNames(trip.id);
  if (trip.status === "reviewed" || trip.end_date < today()) return;
  const master = await sql<PackingItem[]>`select * from travel.packing_items where rider_id = ${await me()} and active order by sort, id`;
  const fit = matchItems(master, trip, legs, stays, await savedWeather(trip));
  const support = hasSupport(trip, legs);
  await sql.begin(async (tx) => {
    // One at a time: two screens opening together must not add an item twice.
    const [t] = await tx<{ new_list: boolean }[]>`select new_list from travel.trips where id = ${trip.id} for update`;
    if (!t) return;
    const rows = await tx<TripItem[]>`select * from travel.trip_items where trip_id = ${trip.id}`;
    const move = !t.new_list;
    if (move && (trip.start_date <= today() || rows.some((r) => r.packed))) return;
    const fits = new Map(fit.map((i) => [String(i.id), i]));
    // These follow the route, the dates and the weather, which can still change: papers for a border, what is only for a night away, sunscreen for hot days.
    const follow = new Set(master.filter((i) => i.border || isWeather(i.cond) || onlyOvernight(i.name) || i.accommodations.includes("Camping")).map((i) => String(i.id)));
    for (const r of rows) {
      const i = fits.get(String(r.item_id));
      // Hidden by the app when it didn't fit any more, and it fits again.
      if (r.removed && !r.taken_off && i && follow.has(String(r.item_id)) && r.source !== "clothing") await tx`update travel.trip_items set removed = false, location = ${locationFor(i.default_location, support, i.bike_ok)} where id = ${r.id}`;
      if (r.source === "clothing" || r.packed || r.removed) continue;
      if (r.source !== "list") {
        if (move && i) await tx`update travel.trip_items set category = ${i.category}, sort = ${i.sort}, important = ${i.important} where id = ${r.id}`;
      } else if (!i) {
        if (move || follow.has(String(r.item_id))) await tx`delete from travel.trip_items where id = ${r.id}`;
      } else if (move) {
        await tx`update travel.trip_items set name = ${i.name}, category = ${i.category}, sort = ${i.sort}, important = ${i.important},
          location = ${locationFor(i.default_location, support, i.bike_ok)} where id = ${r.id}`;
      }
    }
    const have = new Set(rows.map((r) => String(r.item_id)));
    const names = new Set(rows.filter((r) => r.source === "added").map((r) => r.name.toLowerCase()));
    for (const i of fit) {
      if (have.has(String(i.id)) || names.has(i.name.toLowerCase()) || !(move || follow.has(String(i.id)))) continue;
      await tx`insert into travel.trip_items (trip_id, item_id, name, category, qty, location, source, important, sort)
        values (${trip.id}, ${i.id}, ${i.name}, ${i.category}, ${i.qty}, ${locationFor(i.default_location, support, i.bike_ok)}, 'list', ${i.important}, ${i.sort})`;
    }
    if (move) await tx`update travel.trips set new_list = true where id = ${trip.id}`;
  });
}

/** The reminder on the morning of departure: the important items that the rider carries. Empty on every other day. */
export async function morningItems(trip: Trip, legs: Leg[], stays: Stay[]) {
  if (trip.start_date !== today()) return { items: [], done: false };
  await syncList(trip, legs, stays);
  const items = (await tripItems(trip.id)).filter((i) => i.important && !i.other_carries && i.source !== "forgot")
    .map(({ id, name, packed, checked }) => ({ id, name, packed, checked }));
  return { items, done: !!trip.morning_done && iso(trip.morning_done) === trip.start_date };
}

/** "Rarely used" hint once an item has been packed at least 3 times. */
export function rarelyUsed(i: TripItem): string | null {
  const p = i.times_packed ?? 0;
  const u = i.times_unused ?? 0;
  if (p >= 3 && u / p >= 0.6) return `unused on ${u} of ${p} trips`;
  return null;
}
