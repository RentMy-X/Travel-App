import { notFound } from "next/navigation";
import ItemForm from "@/components/ItemForm";
import { Screen } from "@/components/Screen";
import { Stepped, StepScreenHead } from "@/components/Steps";
import { isAdmin } from "@/lib/admin";
import { tripTitles } from "@/lib/title";
import { ownItems } from "@/lib/ownItems";
import { categories, loadTrip } from "@/lib/trips";

export default async function AddItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const back = `/trips/${id}/pack`;
  return (
    <Stepped>
      <StepScreenHead back={back} title="Add an item" sub={tripTitles(t.trip.name, t.trip.direction, t.legs).title} />
      <Screen className="!pb-28"><ItemForm target={{ on: "trip", tripId: +id }} categories={await categories()} known={await ownItems()} admin={await isAdmin()} done={back} /></Screen>
    </Stepped>
  );
}
