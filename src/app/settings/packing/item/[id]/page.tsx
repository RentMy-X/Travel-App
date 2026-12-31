import { notFound } from "next/navigation";
import { setOwnActive } from "@/app/actions";
import AddForm from "@/components/AddForm";
import ItemScreen from "@/components/ItemScreen";
import RemoveButton from "@/components/RemoveButton";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { ofItem } from "@/lib/itemView";
import { activityNotes, categories, laundryDays, options } from "@/lib/trips";
import type { PackingItem } from "@/lib/types";
import { me } from "@/lib/riders";

export default async function OwnItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, back = "/settings/packing", admin = await isAdmin();
  if (id === "new") return <AddForm to={{ list: "own" }} activities={await options("activity")} notes={await activityNotes()} washing={await laundryDays()} categories={await categories()} admin={admin} back={back} />;
  const [i] = /^\d+$/.test(id) ? await sql<PackingItem[]>`select * from travel.packing_items where id = ${id} and rider_id = ${await me()}` : [];
  if (!i) notFound();
  const onDefault = admin ? (await sql`select 1 from travel.default_items where id = ${i.default_id}::bigint or lower(name) = ${i.name.toLowerCase()} limit 1`).length > 0 : undefined;
  return (
    <ItemScreen item={ofItem("own", i)} back={`${back}?at=i${i.id}`} categories={await categories()} activities={await options("activity")} notes={await activityNotes()} washing={await laundryDays()} onDefault={onDefault}
      remove={i.active && <RemoveButton action={setOwnActive.bind(null, i.id, false)} back={back} title={i.name} question="Take it off your list?" note="It no longer comes along on new trips, and comes off trips you have planned, except those you have started packing for. You can put it back.">Take it off the list</RemoveButton>} />
  );
}
