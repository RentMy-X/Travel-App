import { redirect } from "next/navigation";
import CategoryForm from "@/components/CategoryForm";
import { Screen, ScreenHead } from "@/components/Screen";
import { sql } from "@/lib/db";
import { me } from "@/lib/riders";
import { categories } from "@/lib/trips";

export default async function CategoryPage({ params }: { params: Promise<{ id: string; item: string }> }) {
  const { id, item } = await params;
  const back = `/trips/${id}/pack`;
  const [i] = /^\d+$/.test(item) && /^\d+$/.test(id) ? await sql<{ id: number; name: string; category: string; item_id: number | null }[]>`
    select id, name, category, item_id from travel.trip_items
    where id = ${item} and trip_id = ${id} and rider_id = ${await me()} and not removed and source <> 'clothing'` : [];
  if (!i) redirect(back);
  return (
    <>
      <ScreenHead back={back} title={i.name} sub="Packing list" />
      <Screen className="!pb-28"><CategoryForm id={Number(i.id)} category={i.category} categories={await categories()} own={!!i.item_id} back={back} /></Screen>
    </>
  );
}
