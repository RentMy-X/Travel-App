import type { ItemInput } from "@/app/actions";
import { sql } from "./db";
import { toInput } from "./itemInput";
import { me } from "./riders";
import type { PackingItem } from "./types";

/** The rider's own items as the add screen starts with them; `off`: only the ones that were taken off the list. */
export const ownItems = async (off = false): Promise<ItemInput[]> =>
  (await sql<PackingItem[]>`select * from travel.packing_items where rider_id = ${await me()} and (not ${off}::boolean or not active) order by active desc, id`).map((i) => toInput(i));
