import { isAdmin } from "./admin";
import { sql } from "./db";
import { units } from "./myUnits";
import type { Entry } from "./packingFile";
import { me } from "./riders";
import { categories, options } from "./trips";
import type { ClothingRule, DefaultItem, PackingItem } from "./types";

/** Everything the packing list file is about: the rider's own list with the clothing, for an admin the Default list too, in the order of the app. */
export async function listEntries() {
  const rider = await me(), admin = await isAdmin(), headings = await categories();
  const items = await sql<PackingItem[]>`select * from travel.packing_items where rider_id = ${rider} order by sort, name, id`;
  const clothes = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${rider} order by sort, id`;
  const defaults = admin ? await sql<DefaultItem[]>`select * from travel.default_items order by sort, name, id` : [];
  const at = (e: Entry) => { const i = headings.indexOf(e.row.category); return i < 0 ? 99 : i; };
  const own: Entry[] = [...items.map((row): Entry => ({ key: `i${row.id}`, list: "own", clothes: false, row })), ...clothes.map((row): Entry => ({ key: `c${row.id}`, list: "own", clothes: true, row }))];
  const off = (e: Entry) => ((e.row as PackingItem).active ? 0 : 1);
  own.sort((a, b) => off(a) - off(b) || at(a) - at(b));
  const def = defaults.map((row): Entry => ({ key: `d${row.id}`, list: "default", clothes: false, row })).sort((a, b) => at(a) - at(b));
  return { entries: [...own, ...def], admin, headings, activities: await options("activity"), units: await units() };
}
