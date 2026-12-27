import { sql } from "./db";
import { lookAgain, type Fix } from "./gravel";
import { me } from "./riders";
import { measureAgain } from "./twisty";
import type { FuelPlan } from "./types";

/** What riders said about roads, the one that counts first: the rider's own (also before the check, or if it isn't shared), then approved ones of others. */
export async function loadFixes(): Promise<Fix[]> {
  const rider = await me();
  const rows = await sql<Fix[]>`
    select id::int as id, surface, line, rider_id is not distinct from ${rider} as mine
    from travel.road_fixes where rider_id = ${rider} or status = 'approved' order by mine desc, id desc`;
  return [...rows];
}

/** A saved plan whose road has to be looked at once more, for its twisty road or its surface. */
export const roadAgain = (f: FuelPlan | null | undefined, fixes: Fix[]) => measureAgain(f) || lookAgain(f, fixes);
