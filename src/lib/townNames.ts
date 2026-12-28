import type { Sql } from "postgres";
import { setTownList, type TownName } from "./names";

/** How long a server goes on with the list it has: after a change by an admin, other servers follow within this time. */
const FRESH_MS = 60_000;
/** On globalThis, for the same reason as the list itself. */
const state = ((globalThis as { __townsAsked?: { until: number; asking: Promise<void> | null } }).__townsAsked ??= { until: 0, asking: null });

/** Our own names for towns, from the database. Every rider's request passes here (lib/riders.ts). If it fails, the last list stays. */
export async function freshNames(q: Sql): Promise<void> {
  if (Date.now() < state.until) return;
  state.asking ??= load(q).catch((e) => console.error("Reading the town names failed", e)).finally(() => { state.until = Date.now() + FRESH_MS; state.asking = null; });
  await state.asking;
}
/** After a change: read the list again at the next request. */
export const namesChanged = () => { state.until = 0; };

async function load(q: Sql) {
  const rows = await q<(Omit<TownName, "off"> & { active: boolean; v: number })[]>`
    select map_name as map, name, old_name as old, also, lat, lon, active, floor(extract(epoch from updated_at) * 1000)::float8 as v from travel.town_names order by id`;
  if (rows.length) setTownList(Math.max(...rows.map((r) => r.v)), rows.map(({ active, map, name, old, also, lat, lon }) => ({ map, name, old, also, lat, lon, off: !active })));
}
