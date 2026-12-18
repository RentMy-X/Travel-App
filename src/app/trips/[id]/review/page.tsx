import { notFound } from "next/navigation";
import Review from "@/components/Review";
import { categories, involvesBike, loadTrip, tripItems } from "@/lib/trips";
import { today } from "@/lib/dates";

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const items = await tripItems(+id);
  const taken = items.filter((i) => i.source !== "forgot");
  // Only items that were ticked as packed, unless nothing was ticked at all.
  const shown = taken.some((i) => i.packed) ? taken.filter((i) => i.packed) : taken;
  return (
    <Review
      tripId={+id}
      kind={t.trip.kind}
      bike={involvesBike(t.trip, t.legs)}
      early={t.trip.end_date > today()}
      reviewed={t.trip.status === "reviewed"}
      notes={t.trip.review_notes ?? ""}
      items={shown}
      forgot={items.filter((i) => i.source === "forgot")}
      categories={await categories()}
    />
  );
}
