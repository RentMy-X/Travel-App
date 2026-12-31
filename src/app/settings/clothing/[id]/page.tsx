import { notFound } from "next/navigation";
import { setRuleActive } from "@/app/actions";
import ItemScreen from "@/components/ItemScreen";
import RemoveButton from "@/components/RemoveButton";
import { sql } from "@/lib/db";
import { ofRule } from "@/lib/itemView";
import { activityNotes, categories, laundryDays, options } from "@/lib/trips";
import type { ClothingRule } from "@/lib/types";
import { me } from "@/lib/riders";

export default async function ClothingItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, back = "/settings/packing";
  const [r] = /^\d+$/.test(id) ? await sql<ClothingRule[]>`select * from travel.clothing_rules where id = ${id} and rider_id = ${await me()}` : [];
  if (!r) notFound();
  return (
    <ItemScreen item={ofRule(r)} back={`${back}?at=c${r.id}`} categories={await categories()} activities={await options("activity")} notes={await activityNotes()} washing={await laundryDays()}
      remove={r.active && <RemoveButton action={setRuleActive.bind(null, r.id, false)} back={back} title={r.name} question="Take it off your list?" note="It is no longer packed on any trip that isn't packed yet. You can put it back.">Take it off the list</RemoveButton>} />
  );
}
