import { borderCountries } from "./borders";
import { addDays, daysBetween } from "./dates";
import type { TownOption } from "./fuel";
import { haversineKm } from "./geo";
import { roadKey, type PlannedLeg, type PlannedStay } from "./newTrip";
import type { Place } from "./types";

type Pt = [number, number];
type Lookup = (line: Pt[], targetKm: number) => Promise<TownOption[]>;
const short = (n: string) => n.split(",")[0];

/**
 * Overnight towns along one stretch of road, so that every day stays within `limit` km (Jesse, Dec 25: no set itinerary).
 * The days are kept about equally long. The rest is worked out again after each town, because towns are never exactly
 * where a day should end. A day that crosses a border gets `borderOff` km less.
 */
export async function townsAlong(line: Pt[], routeKm: number, limit: number, lookup: Lookup, avoid: string[], borderOff = 0): Promise<TownOption[]> {
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + haversineKm(line[i - 1], line[i]));
  const total = cum[cum.length - 1] || 1;
  const scale = routeKm / total; // road km per km along the line
  const used = new Set(avoid.map(short));
  const part = (a: number, b: number) => line.filter((_, i) => cum[i] >= a && cum[i] <= b);
  const out: TownOption[] = [];
  let pos = 0;
  for (let guard = 0; guard < 40; guard++) {
    const crosses = borderOff > 0 && !!borderCountries(part(pos, pos + limit / scale));
    const day = Math.max(50, limit - (crosses ? borderOff : 0));
    const left = (total - pos) * scale;
    if (left <= day) break;
    const reach = day / scale;
    const even = (total - pos) / Math.ceil(left / day);
    let pick: TownOption | undefined;
    // The even split first; if nothing suitable is there, further out, then closer by.
    for (const target of [even, reach * 0.9, reach * 0.6, reach * 0.35]) {
      const opts = (await lookup(line, pos + target)).filter((t) => !used.has(short(t.name)) && t.km > pos + reach * 0.25 && t.km <= pos + reach && total - t.km > 15 / scale);
      if (opts.length) { pick = opts[0]; break; }
    }
    // Nothing within reach: the nearest town past it, and the day screen will say it is too long.
    if (!pick) {
      const past = (await lookup(line, pos + reach * 1.25)).filter((t) => !used.has(short(t.name)) && t.km > pos + reach && total - t.km > 15 / scale).sort((a, b) => a.km - b.km);
      if (!past.length) break;
      pick = past[0];
    }
    used.add(short(pick.name));
    out.push(pick);
    pos = pick.km;
  }
  return out;
}

/** Split each ride into days with a night in the towns found, and move the dates along. */
export async function withTowns(
  legs: PlannedLeg[], stays: PlannedStay[], trip: { direction: string; start: string; end: string; undated: boolean },
  limit: number, route: (points: Place[]) => Promise<{ line: Pt[]; route_km: number }>, lookup: Lookup, borderOff = 0,
): Promise<{ legs: PlannedLeg[]; stays: PlannedStay[]; end: string; gaps: number }> {
  // The towns for each ride. The same road back uses the same towns the other way round.
  const found = new Map<string, { from: string; towns: Place[]; cut: Place[][] }>();
  let gaps = 0; // roads with fewer towns than the limit asks for
  const split: { towns: Place[]; via: Place[][] }[] = [];
  for (const l of legs) {
    if (l.fixed) { split.push({ towns: [], via: [l.via] }); continue; }
    const k = roadKey(l);
    let f = found.get(k);
    if (!f) {
      const r = await route([l.from, ...l.via, l.to]);
      const towns = await townsAlong(r.line, r.route_km, limit, lookup, [l.from.name, l.to.name, ...l.via.map((v) => v.name)], borderOff);
      if (towns.length < Math.ceil(r.route_km / limit) - 1) gaps++;
      const cum = [0];
      for (let i = 1; i < r.line.length; i++) cum.push(cum[i - 1] + haversineKm(r.line[i - 1], r.line[i]));
      const at = (p: Place) => cum[r.line.reduce((b, pt, i) => (haversineKm(pt, [p.lat, p.lon]) < haversineKm(r.line[b], [p.lat, p.lon]) ? i : b), 0)];
      const cut: Place[][] = towns.map(() => []).concat([[]] as never);
      for (const v of l.via) { const d = towns.findIndex((t) => t.km >= at(v)); cut[d < 0 ? towns.length : d].push(v); }
      f = { from: `${l.from.lat},${l.from.lon}`, towns: towns.map((t) => ({ name: t.name, lat: t.lat, lon: t.lon }) as Place), cut };
      found.set(k, f);
    }
    const same = f.from === `${l.from.lat},${l.from.lon}`;
    split.push(same ? { towns: f.towns, via: f.cut } : { towns: [...f.towns].reverse(), via: [...f.cut].reverse().map((v) => [...v].reverse()) });
  }

  const extra = split.reduce((a, s) => a + s.towns.length, 0);
  const outLegs: PlannedLeg[] = [], outStays: PlannedStay[] = [];
  let day = trip.start;
  legs.forEach((l, i) => {
    const { towns, via } = split[i];
    let from = l.from;
    towns.forEach((t, k) => {
      outLegs.push({ day, from, to: t, via: via[k] });
      outStays.push({ place: t, check_in: day, check_out: addDays(day, 1), added: true });
      day = addDays(day, 1);
      from = t;
    });
    outLegs.push({ day, from, to: l.to, via: via[towns.length] });
    const stay = stays.find((s) => s.check_in === l.day && s.place.name === l.to.name);
    if (!stay) return;
    let nights = daysBetween(stay.check_in, stay.check_out);
    // Fixed dates: the extra riding days come off the time at the destination, down to one night. Then the trip gets longer.
    if (trip.direction === "return" && !trip.undated) nights = Math.max(1, nights - extra);
    if (trip.direction === "oneway") nights = Math.max(0, daysBetween(day, stay.check_out));
    if (!nights) return;
    outStays.push({ ...stay, check_in: day, check_out: addDays(day, nights) });
    day = addDays(day, nights);
  });
  return { legs: outLegs, stays: outStays, end: day, gaps };
}
