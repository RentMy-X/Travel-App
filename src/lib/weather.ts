import { sql } from "./db";
import { fetchJson } from "./http";
import { addDays, daysBetween, eachDay, isUndated, iso, today } from "./dates";
import type { Leg, Place, Stay, Trip, WeatherDay } from "./types";

/** MET Norway (YR) gives a usable forecast about 9 days ahead. Beyond that we use past-years averages. */
export const FORECAST_DAYS = 9;

type DayWx = { tmin: number | null; tmax: number | null; precip_mm: number | null; rain_chance: number | null; wind_ms: number | null; symbol: string | null };

/** Where Jesse is on each day of the trip: the leg's destination on travel days, otherwise where he is staying. */
export function placeByDay(trip: Trip, legs: Leg[], stays: Stay[]): { day: string; place: Place }[] {
  const out: { day: string; place: Place }[] = [];
  let last: Place | null = legs[0]?.from_place ?? stays[0]?.place ?? null;
  for (const day of eachDay(trip.start_date, trip.end_date)) {
    const dayLegs = legs.filter((l) => iso(l.day) === day);
    const stay = stays.find((s) => iso(s.check_in) <= day && day < iso(s.check_out));
    // On a travel day the weather that matters most is at the far end, unless he is heading home.
    let place: Place | null = null;
    if (dayLegs.length) {
      const away = dayLegs.find((l) => l.to_place.name !== legs[0]?.from_place.name);
      place = (away ?? dayLegs[0]).to_place;
      if (!away) place = dayLegs[0].from_place;
    }
    place = place ?? stay?.place ?? last;
    if (place) {
      out.push({ day, place });
      last = place;
    }
  }
  return out;
}

type MetEntry = {
  time: string;
  data: {
    instant: { details: { air_temperature?: number; wind_speed?: number } };
    next_1_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
    next_6_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number; air_temperature_min?: number; air_temperature_max?: number } };
  };
};

async function metForecast(p: Place): Promise<Map<string, DayWx>> {
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${p.lat.toFixed(4)}&lon=${p.lon.toFixed(4)}`;
  const json = await fetchJson<{ properties: { timeseries: MetEntry[] } }>(url);
  const tzMs = Math.round(p.lon / 15) * 3600000; // local solar time, close enough for day buckets
  const days = new Map<string, { temps: number[]; precip: number; wind: number[]; symbols: string[] }>();
  for (const e of json.properties.timeseries) {
    const local = new Date(Date.parse(e.time) + tzMs);
    const day = local.toISOString().slice(0, 10);
    const hour = local.getUTCHours();
    const d = days.get(day) ?? { temps: [], precip: 0, wind: [], symbols: [] };
    const inst = e.data.instant.details;
    if (inst.air_temperature != null) d.temps.push(inst.air_temperature);
    if (inst.wind_speed != null) d.wind.push(inst.wind_speed);
    const n6 = e.data.next_6_hours;
    if (e.data.next_1_hours) {
      d.precip += e.data.next_1_hours.details?.precipitation_amount ?? 0;
      if (hour >= 9 && hour <= 15 && e.data.next_1_hours.summary?.symbol_code) d.symbols.push(e.data.next_1_hours.summary.symbol_code);
    } else if (n6) {
      d.precip += n6.details?.precipitation_amount ?? 0;
      if (n6.details?.air_temperature_min != null) d.temps.push(n6.details.air_temperature_min);
      if (n6.details?.air_temperature_max != null) d.temps.push(n6.details.air_temperature_max);
      if (hour >= 6 && hour <= 12 && n6.summary?.symbol_code) d.symbols.push(n6.summary.symbol_code);
    }
    days.set(day, d);
  }
  const out = new Map<string, DayWx>();
  for (const [day, d] of days) {
    if (d.temps.length < 3) continue; // partial day at the end of the series
    out.set(day, {
      tmin: Math.round(Math.min(...d.temps)),
      tmax: Math.round(Math.max(...d.temps)),
      precip_mm: Math.round(d.precip * 10) / 10,
      rain_chance: d.precip >= 5 ? 90 : d.precip >= 1 ? 70 : d.precip >= 0.2 ? 40 : 10,
      wind_ms: d.wind.length ? Math.round(Math.max(...d.wind)) : null,
      symbol: d.symbols[0] ?? null,
    });
  }
  return out;
}

/** Typical weather: average of the same dates over the last 5 years (Open-Meteo historical archive). */
async function seasonal(p: Place, days: string[]): Promise<Map<string, DayWx>> {
  const first = days[0];
  const last = days[days.length - 1];
  const thisYear = +today().slice(0, 4);
  const years = [1, 2, 3, 4, 5].map((n) => thisYear - n);
  const per = new Map<string, { tmin: number[]; tmax: number[]; precip: number[] }>();
  await Promise.all(
    years.map(async (y) => {
      const s = `${y}${first.slice(4)}`.replace(/-02-29$/, "-02-28");
      const e = addDays(s, daysBetween(first, last));
      const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}&start_date=${s}&end_date=${e}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`;
      const j = await fetchJson<{ daily: { time: string[]; temperature_2m_max: (number | null)[]; temperature_2m_min: (number | null)[]; precipitation_sum: (number | null)[] } }>(url);
      j.daily.time.forEach((t, i) => {
        const target = addDays(first, daysBetween(s, t));
        const d = per.get(target) ?? { tmin: [], tmax: [], precip: [] };
        if (j.daily.temperature_2m_min[i] != null) d.tmin.push(j.daily.temperature_2m_min[i]!);
        if (j.daily.temperature_2m_max[i] != null) d.tmax.push(j.daily.temperature_2m_max[i]!);
        if (j.daily.precipitation_sum[i] != null) d.precip.push(j.daily.precipitation_sum[i]!);
        per.set(target, d);
      });
    }),
  );
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
  const out = new Map<string, DayWx>();
  for (const day of days) {
    const d = per.get(day);
    if (!d) continue;
    const tmin = avg(d.tmin);
    const tmax = avg(d.tmax);
    const pr = avg(d.precip);
    out.set(day, {
      tmin: tmin == null ? null : Math.round(tmin),
      tmax: tmax == null ? null : Math.round(tmax),
      precip_mm: pr == null ? null : Math.round(pr * 10) / 10,
      rain_chance: d.precip.length ? Math.round((100 * d.precip.filter((x) => x >= 1).length) / d.precip.length) : null,
      wind_ms: null,
      symbol: null,
    });
  }
  return out;
}

function isStale(w: WeatherDay | undefined, day: string, placeName: string): boolean {
  if (!w || w.place !== placeName) return true;
  const ageH = (Date.now() - Date.parse(w.fetched_at)) / 3600000;
  const inRange = daysBetween(today(), day) <= FORECAST_DAYS;
  if (w.source === "seasonal") return inRange || ageH > 24 * 30;
  return ageH > 3;
}

/** Load weather for a trip, refreshing stale days. Never throws: returns what it has plus any error text. */
export async function getWeather(trip: Trip, legs: Leg[], stays: Stay[], force = false): Promise<{ days: WeatherDay[]; error: string | null }> {
  if (isUndated(trip.start_date)) return { days: [], error: null };
  const cached = await sql<WeatherDay[]>`select * from travel.weather_days where trip_id = ${trip.id} order by day`;
  const byDay = new Map(cached.map((w) => [iso(w.day), { ...w, day: iso(w.day), fetched_at: new Date(w.fetched_at).toISOString() }]));
  const plan = placeByDay(trip, legs, stays);
  const t = today();
  const need = plan.filter(({ day, place }) => day >= t && (force || isStale(byDay.get(day), day, place.name)));
  let error: string | null = null;

  if (need.length) {
    const groups = new Map<string, { place: Place; days: string[] }>();
    for (const n of need) {
      const g = groups.get(n.place.name) ?? { place: n.place, days: [] };
      g.days.push(n.day);
      groups.set(n.place.name, g);
    }
    for (const g of groups.values()) {
      try {
        const near = g.days.filter((d) => daysBetween(t, d) <= FORECAST_DAYS);
        const far = g.days.filter((d) => daysBetween(t, d) > FORECAST_DAYS);
        const fc = near.length ? await metForecast(g.place) : new Map<string, DayWx>();
        const missing = [...far, ...near.filter((d) => !fc.has(d))].sort();
        const se = missing.length ? await seasonal(g.place, eachDay(missing[0], missing[missing.length - 1])) : new Map<string, DayWx>();
        for (const day of g.days) {
          const w = fc.get(day) ?? se.get(day);
          if (!w) continue;
          const source = fc.has(day) ? "forecast" : "seasonal";
          await sql`
            insert into travel.weather_days (trip_id, day, place, tmin, tmax, precip_mm, rain_chance, wind_ms, symbol, source, fetched_at)
            values (${trip.id}, ${day}, ${g.place.name}, ${w.tmin}, ${w.tmax}, ${w.precip_mm}, ${w.rain_chance}, ${w.wind_ms}, ${w.symbol}, ${source}, now())
            on conflict (trip_id, day) do update set place = excluded.place, tmin = excluded.tmin, tmax = excluded.tmax,
              precip_mm = excluded.precip_mm, rain_chance = excluded.rain_chance, wind_ms = excluded.wind_ms,
              symbol = excluded.symbol, source = excluded.source, fetched_at = now()`;
          byDay.set(day, { day, place: g.place.name, ...w, source, fetched_at: new Date().toISOString() } as WeatherDay);
        }
      } catch (e) {
        error = `Weather for ${g.place.name} could not be loaded (${(e as Error).message}).`;
      }
    }
  }
  const days = plan.map(({ day }) => byDay.get(day)).filter((x): x is WeatherDay => !!x);
  return { days, error };
}

export function weatherEmoji(w: Pick<WeatherDay, "symbol" | "precip_mm" | "rain_chance" | "tmax">): string {
  const s = w.symbol ?? "";
  if (s.includes("thunder")) return "⛈️";
  if (s.includes("snow") || s.includes("sleet")) return "🌨️";
  if (s.includes("rain") || (w.rain_chance ?? 0) >= 60) return "🌧️";
  if (s.includes("fog")) return "🌫️";
  if (s.includes("partlycloudy") || (w.rain_chance ?? 0) >= 35) return "⛅";
  if (s.includes("cloudy")) return "☁️";
  if (s.includes("clearsky") || s.includes("fair")) return "☀️";
  return (w.tmax ?? 20) >= 18 ? "🌤️" : "☁️";
}
