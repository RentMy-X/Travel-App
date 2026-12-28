import "server-only";
import { cache } from "react";
import { sql } from "./db";
import { me } from "./riders";
import { readUnits, type UnitChoice, unitsFor, unitsKey } from "./units";

/** What the rider chose in Settings; km and °C until then. Looked up once per screen. */
export const units = cache(async () => {
  const [r] = await sql<{ value: string }[]>`select value from travel.settings where rider_id = ${await me()} and key = 'units'`;
  return unitsFor(readUnits(r?.value));
});

export async function keepUnits(c: UnitChoice) {
  await sql`insert into travel.settings (key, value) values ('units', ${unitsKey(readUnits(unitsKey(c)))})
    on conflict (rider_id, key) do update set value = excluded.value`;
}
