import { sql } from "./db";
import { OWN_NAMES } from "./names";
import { me } from "./riders";
import { daysSig } from "./undoTowns";

/** Riders whose trips were looked through since this server started. New names are right from the start (lib/names.ts). */
const done = new Set<string>();

/**
 * Puts the app's own names (OWN_NAMES) in the rider's saved trips. Only the names change: routes, fuel stops, the rider's choices
 * for a day and "Undo" stay, because everything that is compared with a name changes along with it. Names the rider typed
 * (trips, places to stay, notes) are left alone. When it fails the page still opens, and the next one tries again.
 */
export async function fixSavedNames(): Promise<void> {
  const rider = await me();
  if (done.has(String(rider))) return;
  try {
    for (const [map, own] of OWN_NAMES) await rename(rider, map, own);
    done.add(String(rider));
  } catch (e) { console.error("Renaming towns in saved trips failed", e); }
}

async function rename(rider: number | string, map: string, own: string) {
  await sql.begin(async (tx) => {
    const like = `%${map}%`;
    const text = (column: string) => tx`${tx(column)} = replace(${tx(column)}, ${map}, ${own})`;
    const json = (column: string) => tx`${tx(column)} = replace(${tx(column)}::text, ${map}, ${own})::jsonb`;
    const undo = await tx<{ trip_id: number; sig: string }[]>`
      select u.trip_id, u.sig from travel.trip_undo u where u.rider_id = ${rider} and (u.before::text like ${like}
        or exists (select 1 from travel.legs l where l.trip_id = u.trip_id and concat(l.from_place, l.to_place, l.via) like ${like})
        or exists (select 1 from travel.stays s where s.trip_id = u.trip_id and s.place::text like ${like})) for update of u`;
    const valid: (number | string)[] = [];
    for (const u of undo) if (u.sig === (await daysSig(tx, u.trip_id))) valid.push(u.trip_id);
    await tx`update travel.legs set ${json("from_place")}, ${json("to_place")}, ${json("via")}, ${json("fuel")}, ${json("wind")},
        ${text("route_for")}, ${text("ferry_choice_for")}, ${text("fuel_error")}
      where rider_id = ${rider} and concat(from_place, to_place, via, fuel, wind, route_for, ferry_choice_for, fuel_error) like ${like}`;
    await tx`update travel.stays set ${json("place")} where rider_id = ${rider} and place::text like ${like}`;
    await tx`update travel.weather_days set ${text("place")} where rider_id = ${rider} and place like ${like}`;
    await tx`update travel.skipped_stations set ${text("label")} where rider_id = ${rider} and label like ${like}`;
    if (undo.length) await tx`update travel.trip_undo set ${json("before")} where trip_id in ${tx(undo.map((u) => u.trip_id))}`;
    for (const id of valid) await tx`update travel.trip_undo set sig = ${await daysSig(tx, id)} where trip_id = ${id}`;
  });
}
