import type { TransactionSql } from "postgres";
import { sql } from "./db";
import { familiar, renameText, townList } from "./names";
import { me } from "./riders";
import type { Leg, Place, Stay } from "./types";
import { daysSig } from "./undoTowns";

/** Which version of the list each rider's trips have, as far as this server knows. */
const done = new Map<string, number>();
const KEY = "town_names";

/**
 * Puts our own names for towns (lib/names.ts) in the rider's saved trips, once after every change of the list. Only the names change:
 * routes, fuel stops, the rider's choices for a day and "Undo" stay, because everything that is compared with a name changes along
 * with it. Names the rider typed (trips, notes) are left alone. When it fails the page still opens, and the next one tries again.
 */
export async function fixSavedNames(): Promise<void> {
  const rider = String(await me()), { version } = townList();
  if ((done.get(rider) ?? -1) >= version) return;
  try {
    await sql.begin(async (tx) => {
      // One at a time: two screens often open together. A server with an older list never puts older names back.
      await tx`select pg_advisory_xact_lock(hashtext('town_names'), ${rider}::int)`;
      const [had] = await tx<{ value: string }[]>`select value from travel.settings where rider_id = ${rider} and key = ${KEY}`;
      if (had && Number(had.value) >= version) return;
      await renameAll(tx, rider);
      await tx`insert into travel.settings (rider_id, key, value) values (${rider}, ${KEY}, ${String(version)}) on conflict (rider_id, key) do update set value = excluded.value`;
    });
    done.set(rider, version);
  } catch (e) { console.error("Renaming towns in saved trips failed", e); }
}

type Named = Pick<Leg, "from_place" | "to_place" | "via"> & { fuel: Record<string, unknown> | null };
const differ = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
const place = <T extends Place>(p: T): T => ({ ...p, name: familiar(p.name, p) });

function day(l: Named): Named {
  const stops = [...((l.fuel?.stops ?? []) as Place[]), ...(l.fuel?.dest_near ? [l.fuel.dest_near as Place] : [])], at = [l.from_place, ...l.via, l.to_place, ...stops];
  // Anything with a name and a place of its own is a town or a stop; the other texts of a plan are the app's own words.
  const walk = (v: unknown, key = ""): unknown => {
    if (typeof v === "string") return key === "vehicle" ? v : renameText(v, at);
    if (Array.isArray(v)) return typeof v[0] === "number" ? v : v.map((x) => walk(x, key));
    if (!v || typeof v !== "object") return v;
    const o = v as Record<string, unknown>, own = typeof o.name === "string" && typeof o.lat === "number" && typeof o.lon === "number";
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, own && k === "name" ? familiar(x as string, o as Place) : walk(x, k)]));
  };
  return { from_place: place(l.from_place), to_place: place(l.to_place), via: l.via.map(place), fuel: walk(l.fuel) as Named["fuel"] };
}

async function renameAll(tx: TransactionSql, rider: string) {
  const undo: (string | number)[] = [];
  for (const u of await tx<{ trip_id: number; sig: string }[]>`select trip_id, sig from travel.trip_undo where rider_id = ${rider} for update`)
    if (u.sig === (await daysSig(tx, u.trip_id))) undo.push(u.trip_id);

  // Per trip, what its towns were called: the weather is kept by town name only.
  const towns = new Map<string, Map<string, string>>();
  const note = (trip: number | string, was: Place, is: Place) => {
    if (was.name === is.name) return;
    const m = towns.get(String(trip)) ?? new Map<string, string>();
    m.set(was.name, is.name).set(was.name.split(",")[0], is.name.split(",")[0]);
    towns.set(String(trip), m);
  };
  const legs = await tx<(Named & { id: number; trip_id: number })[]>`
    select id, trip_id, from_place, to_place, via, fuel - 'line' - 'surface' as fuel from travel.legs where rider_id = ${rider}`;
  for (const l of legs) {
    const n = day(l);
    [l.from_place, l.to_place, ...l.via].forEach((p, i) => note(l.trip_id, p, [n.from_place, n.to_place, ...n.via][i]));
    if (differ([l.from_place, l.to_place, l.via, l.fuel], [n.from_place, n.to_place, n.via, n.fuel])) {
      const fuel = Object.fromEntries(Object.entries(n.fuel ?? {}).filter(([k, v]) => differ(v, l.fuel![k])));
      const was = tx`concat_ws('|', from_place->>'name', via::text, to_place->>'name')`;
      const is = tx`concat_ws('|', ${n.from_place.name}::text, ${tx.json(n.via)}::jsonb::text, ${n.to_place.name}::text)`;
      await tx`update travel.legs set from_place = ${tx.json(n.from_place)}, to_place = ${tx.json(n.to_place)}, via = ${tx.json(n.via)}, fuel = fuel || ${tx.json(fuel as never)}::jsonb,
        route_for = case when route_for = ${was} then ${is} else route_for end,
        ferry_choice_for = case when ferry_choice_for = ${was} then ${is} else ferry_choice_for end where id = ${l.id}`;
    }
  }
  for (const s of await tx<Pick<Stay, "id" | "trip_id" | "place">[]>`select id, trip_id, place from travel.stays where rider_id = ${rider}`) {
    const p = place(s.place);
    note(s.trip_id, s.place, p);
    if (p.name !== s.place.name) await tx`update travel.stays set place = ${tx.json(p)} where id = ${s.id}`;
  }
  for (const [trip, m] of towns) for (const [was, is] of m) await tx`update travel.weather_days set place = ${is} where trip_id = ${trip} and place = ${was}`;
  for (const s of await tx<{ id: number; lat: number; lon: number; label: string }[]>`select id, lat, lon, label from travel.skipped_stations where rider_id = ${rider}`) {
    const label = renameText(s.label, [s]);
    if (label !== s.label) await tx`update travel.skipped_stations set label = ${label} where id = ${s.id}`;
  }

  type Before = { legs?: (Named & { route_for?: string | null; ferry_choice_for?: string | null })[]; stays?: { place: Place }[] };
  for (const u of await tx<{ trip_id: number; before: Before }[]>`select trip_id, before from travel.trip_undo where rider_id = ${rider}`) {
    const b: Before = { ...u.before, stays: u.before.stays?.map((s) => ({ ...s, place: place(s.place) })) };
    if (u.before.legs) b.legs = u.before.legs.map((l) => {
      const at = [l.from_place, ...l.via, l.to_place], words = (t?: string | null) => (t ? renameText(t, at) : t);
      return { ...l, ...day(l), route_for: words(l.route_for), ferry_choice_for: words(l.ferry_choice_for) };
    });
    if (differ(b, u.before)) await tx`update travel.trip_undo set before = ${tx.json(b as never)} where trip_id = ${u.trip_id}`;
  }
  for (const id of undo) await tx`update travel.trip_undo set sig = ${await daysSig(tx, id)} where trip_id = ${id}`;
}
