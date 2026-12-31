import { notFound } from "next/navigation";
import AddForm from "@/components/AddForm";
import { Screen } from "@/components/Screen";
import { Stepped, StepScreenHead } from "@/components/Steps";
import { isAdmin } from "@/lib/admin";
import { tripTitles } from "@/lib/title";
import { activityNotes, categories, laundryDays, loadTrip, options } from "@/lib/trips";

export default async function AddItem({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const back = `/trips/${id}/pack`;
  return (
    <Stepped>
      <StepScreenHead back={back} title="Add an item" sub={tripTitles(t.trip.name, t.trip.direction, t.legs).title} />
      <Screen className="!pb-28"><AddForm to={{ trip: +id }} activities={await options("activity")} notes={await activityNotes()} washing={await laundryDays()} categories={await categories()} admin={await isAdmin()} back={back} /></Screen>
    </Stepped>
  );
}
