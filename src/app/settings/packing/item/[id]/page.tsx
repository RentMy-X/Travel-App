import { notFound } from "next/navigation";
import { setOwnActive } from "@/app/actions";
import ItemForm from "@/components/ItemForm";
import RemoveButton from "@/components/RemoveButton";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { toInput } from "@/lib/itemInput";
import { ownItems } from "@/lib/ownItems";
import { categories, options } from "@/lib/trips";
import type { PackingItem } from "@/lib/types";
import { me } from "@/lib/riders";

export default async function OwnItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [i] = /^\d+$/.test(id) ? await sql<PackingItem[]>`select * from travel.packing_items where id = ${id} and rider_id = ${await me()}` : [];
  if (!i && id !== "new") notFound();
  const admin = await isAdmin();
  const onDefault = !!i && admin && (await sql`select 1 from travel.default_items where id = ${i.default_id}::bigint or lower(name) = ${i.name.toLowerCase()} limit 1`).length > 0;
  const back = "/settings/packing";
  return (
    <ItemForm target={{ on: "own", id: i ? Number(i.id) : 0 }} categories={await categories()} activities={await options("activity")}
      known={i ? [] : await ownItems(true)} admin={admin} start={i && toInput(i, onDefault)}
      done={back} remove={i?.active && <RemoveButton action={setOwnActive.bind(null, i.id, false)} back={back} title={i.name} question="Take it off your list?" note="It no longer comes along on new trips, and comes off trips you have planned, except those you have started packing for. You can put it back.">Remove</RemoveButton>} />
  );
}
