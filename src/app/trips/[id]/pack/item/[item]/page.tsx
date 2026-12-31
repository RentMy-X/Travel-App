import { redirect } from "next/navigation";
import ItemScreen from "@/components/ItemScreen";
import { Screen } from "@/components/Screen";
import { Stepped, StepScreenHead } from "@/components/Steps";
import { isAdmin } from "@/lib/admin";
import { isUndated } from "@/lib/dates";
import { sql } from "@/lib/db";
import { ofItem, ofRow, ofRule } from "@/lib/itemView";
import { me } from "@/lib/riders";
import { activityNotes, categories, hasSupport, laundryDays, options, syncList } from "@/lib/trips";
import { tripWithWeather } from "@/lib/tripview";
import type { ClothingRule, PackingItem, TripItem } from "@/lib/types";

/** One item of a trip's packing list. In the address: "c5" is clothing 5, "i5" the rider's own item 5, "t5" something that is only on this trip. */
export default async function TripItemPage({ params }: { params: Promise<{ id: string; item: string }> }) {
  const { id, item } = await params, back = `/trips/${id}/pack`;
  const [, kind, n] = item.match(/^([cit])(\d{1,15})$/) ?? [];
  if (!kind || !/^\d+$/.test(id)) redirect(back);
  const t = await tripWithWeather(+id); // also works out the clothing again after a change
  if (!t) redirect(back);
  await syncList(t.trip, t.legs, t.stays);
  const rider = await me(), admin = await isAdmin();
  const [rule] = kind === "c" ? await sql<ClothingRule[]>`select * from travel.clothing_rules where id = ${n} and rider_id = ${rider}` : [];
  const [own] = kind === "i" ? await sql<PackingItem[]>`select * from travel.packing_items where id = ${n} and rider_id = ${rider}` : [];
  const [row] = await sql<TripItem[]>`select * from travel.trip_items where trip_id = ${id} and rider_id = ${rider} and not removed
    and ${kind === "c" ? sql`rule_id = ${n}` : kind === "i" ? sql`item_id = ${n}` : sql`id = ${n} and item_id is null and rule_id is null`} order by id limit 1`;
  const view = rule ? ofRule(rule) : own ? ofItem("own", own) : row ? ofRow(row) : null;
  if (!view || (kind === "t" && !row)) redirect(back);
  const onDefault = own && admin ? (await sql`select 1 from travel.default_items where id = ${own.default_id}::bigint or lower(name) = ${own.name.toLowerCase()} limit 1`).length > 0 : undefined;
  return (
    <Stepped>
      <StepScreenHead back={`${back}?at=${item}`} title={view.name} sub={`Packing list, ${row?.category ?? view.category}`} />
      <Screen className="!pb-28">
        <ItemScreen item={view} back={`${back}?at=${item}`} categories={await categories()} activities={await options("activity")} notes={await activityNotes()} washing={await laundryDays()} onDefault={onDefault}
          trip={{ id: +id, support: hasSupport(t.trip, t.legs), group: !!t.trip.is_group, undated: isUndated(t.trip.start_date), row: row ? { ...row, qty: Number(row.qty) } : null, appQty: rule ? t.clothing.amounts.get(String(rule.id)) ?? null : null, why: rule ? t.clothing.whys.get(String(rule.id)) ?? null : null }} />
      </Screen>
    </Stepped>
  );
}
