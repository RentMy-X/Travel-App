import { redirect } from "next/navigation";
import { Screen, ScreenHead } from "@/components/Screen";
import TakeOff from "@/components/TakeOff";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { me } from "@/lib/riders";

export default async function TakeOffPage({ params }: { params: Promise<{ id: string; item: string }> }) {
  const { id, item } = await params;
  const back = `/trips/${id}/pack`;
  const [i] = /^\d+$/.test(item) ? await sql<{ id: number; name: string; default_id: number | null }[]>`
    select ti.id, ti.name, pi.default_id from travel.trip_items ti left join travel.packing_items pi on pi.id = ti.item_id
    where ti.id = ${item} and ti.trip_id = ${id} and ti.rider_id = ${await me()} and not ti.removed` : [];
  if (!i) redirect(back);
  return (
    <>
      <ScreenHead back={back} title={`Take off ${i.name}?`} sub="Packing list" />
      <Screen className="!pb-28"><TakeOff id={Number(i.id)} back={back} admin={!!i.default_id && (await isAdmin())} /></Screen>
    </>
  );
}
