import { borderCountries } from "./borders";
import { addDays, daysBetween } from "./dates";
import type { TownHas, TownOption } from "./fuel";
import { cityOf } from "./cities";
import { haversineKm } from "./geo";
import type { Surface } from "./gravel";
import { rideClock, twistyKm } from "./hours";
import type { Level } from "./levels";
import { borderDayKm, HOURS_SLACK, MAX_NIGHTS, twistyCut } from "./limits";
import { roadKey, type PlannedLeg, type PlannedStay } from "./newTrip";
import type { Progress } from "./progress";
import { knownNights, scenicRoad, sleptIn } from "./scenicRoads";
import type { Place } from "./types";
import { cumulative, LATE_KM, nearestKm, offOf, samePlace, visitShare } from "./visits";

type Pt = [number, number];
type Lookup = (line: Pt[], targetKm: number, within?: number) => Promise<TownOption[]>;
/** What the map knows in a town for the night; null when it can't say. */
type Has = (t: TownOption) => Promise<TownHas | null>;
/** The trip has more nights than the app looks for. The message is for the rider. */
export class TooLong extends Error {}
/** This part is done and there is more to do: ask again. */
export class Pause extends Error {}
export type Road = { line: Pt[]; route_km: number; ride_min?: number; tar_kmh?: number | null; twisty_km?: number; twisty_at?: [number, number][]; surface?: Surface | null;
  /** Part of it is a ferry. */
  sea?: boolean;
  /** A scenic road: the places it goes through. Empty when the direct road is as good. */
  via?: Place[] };
/** What earlier parts found, by ride, and how to keep what this one finds. */
export type Work = { roads: Record<string, Road>; nights: Record<string, NightTown[]>; saveRoad: (k: string, r: Road) => Promise<void>; saveNights: (k: string, n: NightTown[]) => Promise<void> };
/** `hours`: the most riding hours a day. `level`: how the group rides on gravel. `full`: with the rider's own maximum as the limit, the bike's own one. `onProgress` hears about every night found. After `until` (ms) the app stops with Pause once a night is saved.
 * `scenic`: look for scenic roads and well-known towns (lib/scenicRoads.ts), for this pace; `spare`: the riding days that may add. */
export type PlanOpts = { onProgress?: (p: Progress) => void; until?: number; work?: Work; hours?: number; level?: Level; full?: number; scenic?: "own" | "leisurely" | null; spare?: number };
const short = (n: string) => n.split(",")[0];

/** A good town for the night (Jesse, Dec 26): a town or city, not a village, with fuel, three places to stay and two to eat. */
const GOOD: TownHas = { beds: 3, meals: 2 };
async function firstOf(towns: TownOption[], ok: (t: TownOption) => Promise<boolean>): Promise<TownOption | undefined> {
  for (const t of towns) if (await ok(t)) return t;
  return undefined;
}

/** A visit on the way: where it is on the line, and the share of a day it takes. */
export type VisitAt = { at: number; off: number; place: Place };
/** A town for the night. `visit`: the rider gets there too late, so the visit is for the next morning. */
export type NightTown = TownOption & { visit?: VisitAt };

/** The share of the limit a visit takes. With the rider's own maximum it comes off the bike's limit `full` first, so a short day often has time for it. */
const visitOff = (off: number, limit: number, full: number) => (full > limit ? Math.max(0, 1 - (full * (1 - off)) / limit) : off);

/**
 * Overnight towns along one stretch of road, so that every day stays within `limit` km (Jesse, Dec 25: no set itinerary).
 * The days are kept about equally long. The rest is worked out again after each town, because towns are never exactly
 * where a day should end. A day that crosses a border is shorter (borderDayKm), and a visit takes its share of the day.
 * On a leisurely trip a day may run `extra` km over, when that saves a night or reaches a good town (Jesse, Dec 26).
 * `hours`: the most riding hours a day; the first of the two limits counts. `road`: the map service's time for the road and where it is twisty or gravel.
 * `start`: nights found before, to carry on from; `onNight` is called after each new one, with the road km it is at.
 * `full`: the bike's own limit, when `limit` is the rider's own maximum: a border comes off that one. `nights`: stop after so many. `known`: well-known towns on this road, preferred for the night. `bends`: twisty road makes a day shorter,
 * as on the day's own screen: a scenic road has more of it.
 * A visit that leaves almost no riding is not slept at by itself: the day goes on a little, and the app asks the rider.
 */
export async function townsAlong(line: Pt[], routeKm: number, limit: number, lookup: Lookup, avoid: string[], has: Has, visits: VisitAt[] = [], morning = 0, extra = 0, onNight?: (found: NightTown[], km: number) => Promise<void>, start: NightTown[] = [], hours = Infinity, road: Partial<Road> = {}, level: Level = "beginner", full = limit, nights = Infinity, known: (TownOption & { v: number })[] = [], bends = false): Promise<NightTown[]> {
  const cum = cumulative(line);
  const total = cum[cum.length - 1] || 1;
  const scale = routeKm / total; // road km per km along the line
  const clock = rideClock({ ...road, line, route_km: routeKm }, level);
  const used = new Set([...avoid, ...start.map((t) => t.name)].map(short));
  const part = (a: number, b: number) => line.filter((_, i) => cum[i] >= a && cum[i] <= b);
  const out: NightTown[] = [...start], before = start[start.length - 1];
  const good = async (t: TownOption) => {
    if (!t.big || !t.fuel) return false;
    const h = (await has(t)) ?? GOOD;
    return h.beds >= GOOD.beds && h.meals >= GOOD.meals;
  };
  const canSleep = async (t: TownOption) => ((await has(t)) ?? GOOD).beds > 0;
  // On short days, towns are looked for closer around where the day could end: in a full region the map gives only so many at a time.
  const within = full > limit ? Math.max(25, Math.min(70, Math.round(limit * 0.35))) : 70, late50 = full > limit ? 0 : LATE_KM;
  let pos = before?.km ?? 0, early = before ? before.visit?.off ?? (before.off ?? 0) / limit : morning; // `early`: the share of the day a visit before leaving takes
  for (let guard = 0; guard < 2 * MAX_NIGHTS && out.length < nights; guard++) {
    // With a border ahead: as far as the shorter day goes, or to a night before the border if that is further.
    // Or as far as the hours of a day go from here.
    const here = pos * scale, hoursKm = clock.total - clock.at(here) <= hours + HOURS_SLACK ? Infinity : Math.max(50, clock.reach(here, hours) - here);
    const twisty = (km: number) => (bends ? 1 - (twistyCut({ route_km: km, twisty_km: twistyKm({ ...road, route_km: routeKm }, here, here + km) })?.off ?? 0) : 1);
    const allowed = (km: number) => Math.min(limit * twisty(km), hoursKm, borderDayKm(full, borderCountries(part(pos, pos + km / scale))));
    const over = allowed(limit);
    let day = over;
    for (let hi = limit; over < limit && hi - day > 5;) {
      const mid = (day + hi) / 2;
      if (allowed(mid) >= mid) day = mid; else hi = mid;
    }
    const stretch = day > over ? 0 : Math.max(0, Math.min(extra, hoursKm - day)); // running on would take the rider over the border after all
    const left = (total - pos) * scale;
    const ahead = visits.filter((v) => (out.length ? v.at > pos : v.at >= pos));
    // Ride the day in thought, visit by visit.
    let spent = early * day, late: VisitAt | null = null, sleepAt: VisitAt | null = null, done = 0;
    for (const v of ahead) {
      const room = day - spent - (v.at - pos) * scale, cost = v.off * day;
      if (room < 0) break;
      const later = ahead.slice(done + 1).reduce((a, x) => a + x.off * day, 0);
      const finishes = (total - v.at) * scale + later <= room - cost;
      if (room - cost < late50 && !finishes) {
        if (room < cost / 2) { sleepAt = v; break; }
        late = v;
      }
      spent += cost;
      done++;
      if (late) break;
    }
    if (sleepAt) {
      out.push({ name: sleepAt.place.name, lat: sleepAt.place.lat, lon: sleepAt.place.lon, km: sleepAt.at, fuel: false, visit: sleepAt });
      pos = sleepAt.at;
      early = sleepAt.off;
      await onNight?.(out, pos * scale);
      continue;
    }
    if (!late && done === ahead.length && left <= day - spent + stretch) break;
    const from = late ? late.at : pos;
    const reach = late ? Math.max(day - spent - (late.at - pos) * scale, LATE_KM + 10) / scale : (Math.max(50, day - spent)) / scale;
    // Riding days still needed from here, and whether a night in `t` keeps it at that.
    const effort = left + early * day + ahead.reduce((a, v) => a + v.off * day, 0);
    // On a road with twisty parts the days ahead are not all like this one.
    const most1 = (at: number) => limit * (1 - (twistyCut({ route_km: routeKm - at, twisty_km: twistyKm({ ...road, route_km: routeKm }, at, routeKm) })?.off ?? 0));
    const need = bends ? Math.ceil(effort / (most1(here) + stretch)) : Math.ceil((effort - stretch) / day);
    const keeps = (t: TownOption) => !!late || (total - t.km) * scale + (t.off ?? 0) + ahead.filter((v) => v.at > t.km).reduce((a, v) => a + v.off * day, 0) <= (bends ? (need - 1) * most1(t.km * scale) : (need - 1) * day + stretch);
    // Where an evenly shared day would end, visits counted in.
    let even = from + reach / 2;
    if (!late) {
      let budget = effort / need - early * day;
      even = pos + budget / scale;
      for (const v of ahead.slice(0, done)) {
        const d = (v.at - pos) * scale;
        if (budget < d) break;
        budget = Math.max(d + 25, budget - v.off * day);
        even = pos + budget / scale;
      }
    }
    const most = from + reach + stretch / scale;
    const offKm = (t: TownOption) => (t.off ?? 0) / scale;
    const fame = (t: TownOption & { v: number }) => t.v - (2 * Math.abs(t.km - even)) / reach;
    const near: TownOption[] = [];
    let pick: NightTown | undefined;
    // Where an evenly shared day ends first; if there is no good town, further out, then closer by. A day of less than
    // 60% of the reach only when nothing else will do.
    const spots = [even, from + reach * 0.9, ...(stretch ? [from + reach + stretch / scale / 2] : []), from + reach * 0.6, from + reach * 0.35];
    // A well-known town where the day may end anyway, the best known and the closest to an even day first.
    if (!late) pick = await firstOf(known.filter((t) => !used.has(short(t.name)) && t.km >= from + reach * 0.5 && t.km + offKm(t) <= from + reach + Math.max(stretch / 2, stretch - 10) / scale && total - t.km > 15 / scale && keeps(t))
      .sort((a, b) => fame(b) - fame(a)), canSleep);
    if (!pick) for (const spot of spots) {
      for (const t of await lookup(line, spot, within)) {
        if (used.has(short(t.name)) || near.some((x) => x.name === t.name)) continue;
        if (t.km > from + (late ? 0 : reach * 0.25) && t.km + offKm(t) <= most && total - t.km > 15 / scale) near.push(t);
      }
      pick = await firstOf(near.filter((t) => keeps(t) && t.km + offKm(t) <= from + reach), good) ?? await firstOf(near.filter(keeps), good);
      if (pick) break;
    }
    const inTime = near.filter((t) => t.km >= from + reach * 0.6);
    // Only a good town is worth riding over the limit for. The map misses places, so a town that falls short still beats a village.
    const calm = inTime.filter((t) => t.km + offKm(t) <= from + reach);
    pick ??= await firstOf(calm, good) ?? await firstOf(inTime, good) ?? await firstOf(calm.filter((t) => t.big), canSleep) ?? await firstOf(calm, canSleep) ?? await firstOf(near, good)
      ?? calm.find(keeps) ?? calm[0] ?? near.find((t) => t.km + offKm(t) <= from + reach);
    // Nothing within reach: the nearest town past it, and the day screen will say it is too long.
    if (!pick) {
      let past: TownOption[] = [];
      for (let at = from + reach * 1.25, n = 0; !past.length && n < 480 / (within * 1.7) && at < total; at += within * 1.7, n++) {
        past = (await lookup(line, at, within)).filter((t) => !used.has(short(t.name)) && t.km + offKm(t) > from + reach && total - t.km > 15 / scale).sort((a, b) => a.km - b.km);
      }
      if (!past.length) break;
      pick = past[0];
    }
    used.add(short(pick.name));
    out.push(pick);
    pos = pick.km;
    early = (pick.off ?? 0) / limit; // the way back to the road from the middle of a city
    await onNight?.(out, pos * scale);
  }
  return out;
}

/**
 * The nights of a scenic road, all in well-known towns or towns on a scenic road, in the fewest riding days it can be done and the days about equally long; null when there are
 * too few of them for `most` days. It looks at the whole road at once, where townsAlong goes from night to night.
 */
async function wellKnown(r: Road, limit: number, stretch: number, hours: number, level: Level, full: number, bends: boolean, most: number, avoid: string[], has: Has): Promise<TownOption[] | null> {
  const cum = cumulative(r.line), scale = r.route_km / (cum[cum.length - 1] || 1), clock = rideClock(r, level), used = new Set(avoid.map(short));
  let towns = knownNights(r.line, true).filter((t) => !used.has(short(t.name)) && t.km * scale > 30 && t.km * scale < r.route_km - 30).sort((a, b) => a.km - b.km);
  const day = (a: number, b: number, off: number): number | null => {
    const km = b - a + off, cut = bends ? twistyCut({ route_km: b - a, twisty_km: twistyKm(r, a, b) })?.off ?? 0 : 0;
    const max = Math.min(limit * (1 - cut), borderDayKm(full, borderCountries(r.line.filter((_, i) => cum[i] * scale >= a && cum[i] * scale <= b))));
    return km > max + stretch - Math.min(stretch, 8) || clock.at(b) - clock.at(a) > hours + HOURS_SLACK ? null : Math.max(0, km - max) / limit;
  };
  for (;;) {
    const at = [0, ...towns.map((t) => t.km * scale), r.route_km], off = [0, ...towns.map((t) => t.off ?? 0), 0], worth = [0, ...towns.map((t) => t.v), 0], end = at.length - 1;
    const over = at.map((b, j) => at.map((a, i) => (i < j ? day(a, b, off[i] + off[j]) : null)));
    let plan: number[] | null = null;
    for (let days = 1; days <= most && !plan; days++) {
      const best = at.map(() => new Array<number>(days + 1).fill(Infinity)), prev = at.map(() => new Array<number>(days + 1).fill(-1)), even = r.route_km / days;
      best[0][0] = 0;
      for (let j = 1; j <= end; j++) for (let i = 0; i < j; i++) {
        const o = over[j][i];
        if (o == null) continue;
        const cost = 1.2 * ((at[j] - at[i] - even) / even) ** 2 + 2 * o - 1.6 * worth[j];
        for (let d = 0; d < days; d++) if (best[i][d] + cost < best[j][d + 1]) { best[j][d + 1] = best[i][d] + cost; prev[j][d + 1] = i; }
      }
      if (best[end][days] === Infinity) continue;
      plan = [];
      for (let j = prev[end][days], d = days - 1; j > 0; j = prev[j][d], d--) plan.unshift(j - 1);
    }
    if (!plan) return null;
    const nights = plan.map((i) => towns[i]), none = new Set<TownOption>();
    for (const t of nights) { const h = (await has(t)) ?? GOOD; if (h.beds < (t.v ? 1 : GOOD.beds) || (!t.v && h.meals < GOOD.meals)) none.add(t); }
    if (!none.size) return nights.map(({ name, lat, lon, km, fuel, big, off }) => ({ name, lat, lon, km, fuel, big, ...(off ? { off } : {}) }));
    towns = towns.filter((t) => !none.has(t));
  }
}

/** Split each ride into days with a night in the towns found, and move the dates along. */
export async function withTowns(
  asked: PlannedLeg[], stays: PlannedStay[], trip: { direction: string; start: string; end: string; undated: boolean },
  limit: number, route: (points: Place[]) => Promise<Road>, lookup: Lookup, has: Has, stretch = 0, { onProgress, until, work, hours = Infinity, level = "beginner", full = limit, scenic = null, spare = 0 }: PlanOpts = {},
): Promise<{ legs: PlannedLeg[]; stays: PlannedStay[]; end: string; gaps: number }> {
  // A ride gets the places of its scenic road; what an earlier one was like is no longer true.
  const legs = asked.map((l): PlannedLeg => (l.fixed || typeof l.from.ride !== "object" ? l : { ...l, from: { ...l.from, ride: undefined } }));
  // The months of the trip, for scenic roads that close in winter. Without dates nobody knows.
  const months: number[] = [];
  if (!trip.undated) for (let d = trip.start.slice(0, 7); d <= trip.end.slice(0, 7) && months.length < 12; d = addDays(`${d}-28`, 7).slice(0, 7)) months.push(Number(d.slice(5)));
  // The towns for each ride. The same road back uses the same towns the other way round.
  const found = new Map<string, { from: string; towns: Place[]; cut: Place[][] }>();
  const key = (l: PlannedLeg, n: number) => `${roadKey(l)}${visitShare(l) ? `#${n}` : ""}`; // with visits, the same road the other way round is a different ride
  // All roads first: then it is known how much there is to do, and whether that is too much.
  onProgress?.({ nights: 0 });
  const roads = new Map<string, Road>(Object.entries(work?.roads ?? {}));
  const used = new Set<string>();
  /** What a day comes to on a road: the km limit, or how far the hours go on it. */
  const dayOn = (r: Road) => Math.min(limit, (r.route_km * hours) / (rideClock(r, level).total || 1));
  const daysOn = (r: Road) => Math.max(1, Math.ceil(r.route_km / dayOn(r)));
  // With the rider's own maximum, twisty road comes off the bike's limit, which is far away.
  const bends = scenic === "leisurely";
  const fewest = (r: Road, more: number, off = 0) => Math.ceil(r.route_km / (Math.min(dayOn(r), limit * (1 - off)) + more));
  const SPACED = 0.93; // towns are never spaced perfectly, as in lib/newTrip.ts daysFor
  /** Rides with a scenic road: the ride by the direct one, its riding days, and the most days the scenic one may take. `later`: the scenic ride took more, and waits for what the direct one takes. */
  const direct = new Map<number, { leg: PlannedLeg; most: number; days: number; later?: { leg: PlannedLeg; days: number } }>();
  const nightsOf = new Map<string, NightTown[]>(), no = new Set<string>(); // `no`: scenic roads that take too many days
  let allKm = 0, allDays = 0;
  for (const [n, l] of legs.entries()) {
    if (l.fixed) continue;
    let k = key(l, n);
    let r = roads.get(k);
    if (!r) {
      r = await route([l.from, ...l.via, l.to]);
      roads.set(k, r);
      await work?.saveRoad(k, r);
    }
    if (scenic && daysOn(r) <= MAX_NIGHTS) {
      const plain = r, days = fewest(r, stretch), most = days + spare;
      const fits = (x: Road) => { const off = bends ? twistyCut(x)?.off ?? 0 : 0; return (fewest(x, stretch, off) <= 1 || fewest({ ...x, route_km: x.route_km / SPACED }, stretch, off) <= most) && fewest(x, 0, off) <= fewest(plain, 0) + spare; };
      const saved = `scenic|${months.join()}|${k}`;
      let s = roads.get(saved);
      if (!s) {
        let found: Awaited<ReturnType<typeof scenicRoad>> = null;
        // The direct road is always there to fall back on.
        try { found = await scenicRoad(l, r, scenic, limit, route, fits, months); } catch (e) { console.error("Looking for a scenic road failed", e); }
        s = found ? { ...found.road, via: found.via } : { line: [], route_km: r.route_km, via: [] };
        roads.set(saved, s);
        await work?.saveRoad(saved, s);
      }
      if (s.via?.length) {
        const back = haversineKm([s.line[0][0], s.line[0][1]], [l.from.lat, l.from.lon]) > haversineKm([s.line[0][0], s.line[0][1]], [l.to.lat, l.to.lon]);
        const via = (back ? [...s.via].reverse() : s.via).map((v) => (v.scenic ? v : l.via.find((x) => samePlace(x, v)) ?? v));
        direct.set(n, { leg: l, most, days });
        legs[n] = { ...l, via, from: { ...l.from, ride: { km: Math.max(0, s.route_km - r.route_km), days: 0 } } };
        k = key(legs[n], n);
        roads.set(k, s);
        r = s;
      }
    }
    used.add(k);
    allKm += r.route_km;
    allDays += daysOn(r);
  }
  const all = [...used].map((k) => roads.get(k)!);
  const total = all.reduce((a, r) => a + r.route_km, 0);
  const about = all.reduce((a, r) => a + Math.max(0, Math.ceil(r.route_km / dayOn(r)) - 1), 0);
  if (about > MAX_NIGHTS) throw new TooLong(`This trip is too long for the app to plan: about ${allKm.toLocaleString("en-US")} km, or ${allDays} riding days of up to ${limit} km${hours < Infinity ? ` or ${hours} hours` : ""}. The app can choose the towns for up to about ${MAX_NIGHTS} nights. Plan a shorter part of it.`);
  let doneKm = 0, nights = 0, last: string | undefined;
  const step = (more: number, km: number, name?: string) => {
    onProgress?.({ nights: nights + more, km: Math.min(total, doneKm + km), total, last: name ?? last });
  };
  if (total) step(0, 0);
  let gaps = 0; // roads with fewer towns than the limits ask for
  const split: { towns: Place[]; via: Place[][] }[] = [];
  for (let n = 0; n < legs.length; n++) {
    const d = direct.get(n);
    if (d && no.has(key(legs[n], n))) { legs[n] = d.leg; direct.delete(n); }
    const l = legs[n];
    if (l.fixed) { split.push({ towns: [], via: [l.via] }); continue; }
    const k = key(l, n);
    let f = found.get(k);
    if (!f) {
      const r = roads.get(k)!;
      const cum = cumulative(r.line);
      const along = l.via.map((place) => ({ place, at: nearestKm(r.line, cum, place) }));
      const visits = along.filter((v) => v.place.visit).map((v) => ({ ...v, off: visitOff(offOf(v.place), limit, full) })).sort((a, b) => a.at - b.at);
      // Found in an earlier part. A visit slept at is one of this ride's own visits again.
      const start = (nightsOf.get(k) ?? work?.nights[k] ?? []).map((t) => (t.visit ? { ...t, visit: visits.find((v) => v.at === t.visit!.at && samePlace(v.place, t.visit!.place)) } : t));
      const scale = r.route_km / (cum[cum.length - 1] || 1);
      if (start.length) step(start.length, start[start.length - 1].km * scale, short(start[start.length - 1].name));
      // Nor a night in the city of the suburb a ride starts or ends in.
      const avoid = [l.from.name, l.to.name, ...l.via.filter((v) => !v.scenic).map((v) => v.name), ...[cityOf(l.from), cityOf(l.to)].flatMap((c) => c?.name ?? [])], scenicNow = direct.has(n) && l !== d?.leg;
      const known = scenicNow && !start.length && !visits.length && !offOf(l.from) ? await wellKnown(r, limit, stretch, hours, level, full, bends, d!.most === Infinity ? MAX_NIGHTS : d!.most, avoid, has) : null;
      if (known?.length) { last = short(known[known.length - 1].name); await work?.saveNights(k, known); }
      const towns: NightTown[] = known ?? await townsAlong(r.line, r.route_km, limit, lookup, avoid, has, visits, visitOff(offOf(l.from), limit, full), stretch, async (t, km) => {
        last = short(t[t.length - 1].name);
        step(t.length, km);
        await work?.saveNights(k, t);
        if (until && Date.now() > until) throw new Pause();
      }, start, hours, r, level, full, Infinity, scenic ? knownNights(r.line) : [], bends && scenicNow);
      nightsOf.set(k, towns);
      const days = towns.length + 1;
      // More riding days than there should be. The direct road may take more too, as towns are never spaced perfectly: then the scenic one it is, else the direct one.
      if (d && !d.later && days > d.most) {
        d.later = { leg: l, days };
        legs[n--] = d.leg;
        continue;
      }
      if (d?.later && l === d.leg) {
        const { leg, days: longer } = d.later;
        if (longer <= days + spare) {
          Object.assign(d, { most: Infinity, days });
          delete d.later;
          legs[n--] = leg;
          continue;
        }
        no.add(key(leg, n));
        direct.delete(n);
      }
      doneKm += r.route_km;
      nights += towns.length;
      if (towns.length < Math.ceil(r.route_km / (dayOn(r) + stretch)) - 1) gaps++;
      const cut: Place[][] = Array.from({ length: towns.length + 1 }, () => []);
      for (const v of along) {
        if (towns.some((t) => t.visit?.place === v.place) || sleptIn(v.place, towns.map(({ name, lat, lon }) => ({ name, lat, lon })))) continue; // slept there, visited the next morning
        const d = towns.findIndex((t) => t.km >= v.at);
        cut[d < 0 ? towns.length : d].push(v.place);
      }
      f = { from: `${l.from.lat},${l.from.lon}`, towns: towns.map((t) => ({ name: t.name, lat: t.lat, lon: t.lon, ...(t.visit ? { visit: t.visit.place.visit } : {}) })), cut };
      found.set(k, f);
    }
    const ride = l.from.ride;
    if (direct.has(n) && d && ride && ride !== "direct") legs[n] = { ...l, from: { ...l.from, ride: { ...ride, days: Math.max(0, f.towns.length + 1 - d.days) } } };
    const same = f.from === `${l.from.lat},${l.from.lon}`;
    split.push(same ? { towns: f.towns, via: f.cut } : { towns: [...f.towns].reverse(), via: [...f.cut].reverse().map((vs) => [...vs].reverse().map((v) => l.via.find((x) => samePlace(x, v)) ?? v)) });
  }

  const extra = split.reduce((a, s) => a + s.towns.length, 0);
  // The destination is the night furthest from the start; other towns keep the nights the rider gave them.
  const far = (s: PlannedStay) => haversineKm([legs[0].from.lat, legs[0].from.lon], [s.place.lat, s.place.lon]);
  const dest = stays.reduce<PlannedStay | null>((a, s) => (!a || far(s) > far(a) ? s : a), null);
  const outLegs: PlannedLeg[] = [], outStays: PlannedStay[] = [];
  let day = trip.start;
  legs.forEach((l, i) => {
    const { towns, via } = split[i];
    let from = l.from;
    towns.forEach((t, k) => {
      const place = { name: t.name, lat: t.lat, lon: t.lon };
      outLegs.push({ day, from, to: place, via: via[k] });
      outStays.push({ place, check_in: day, check_out: addDays(day, 1), added: true });
      day = addDays(day, 1);
      from = t;
    });
    outLegs.push({ day, from, to: l.to, via: via[towns.length] });
    const stay = stays.find((s) => s.check_in === l.day && s.place.name === l.to.name);
    if (!stay) return;
    let nights = daysBetween(stay.check_in, stay.check_out);
    // Fixed dates: the extra riding days come off the time at the destination, down to one night. Then the trip gets longer.
    if (trip.direction === "return" && !trip.undated && stay === dest) nights = Math.max(1, nights - extra);
    if (trip.direction === "oneway" && i === legs.length - 1) nights = Math.max(0, daysBetween(day, stay.check_out));
    if (!nights) return;
    outStays.push({ ...stay, check_in: day, check_out: addDays(day, nights) });
    day = addDays(day, nights);
  });
  return { legs: outLegs, stays: outStays, end: day, gaps };
}
