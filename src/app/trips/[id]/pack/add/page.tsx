import { notFound } from "next/navigation";
import AddForm from "@/components/AddForm";
import { Screen, ScreenHead } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";
import { tripTitles } from "@/lib/title";
import { categories, loadTrip } from "@/lib/trips";

export default async function AddItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const back = `/trips/${id}/pack`;
  return (
    <>
      <ScreenHead back={back} title="Add an item" sub={tripTitles(t.trip.name, t.trip.direction, t.legs).title} />
      <Screen className="!pb-28"><AddForm to={{ trip: +id }} categories={await categories()} admin={await isAdmin()} back={back} /></Screen>
    </>
  );
}
