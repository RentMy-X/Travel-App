import { notFound } from "next/navigation";
import Review from "@/components/Review";
import { activityNotes, categories, laundryDays, loadTrip, options, syncNames, tripItems } from "@/lib/trips";
import { isAdmin } from "@/lib/admin";
import { today } from "@/lib/dates";
import { tripTitles } from "@/lib/title";

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  await syncNames(+id);
  const items = await tripItems(+id);
  const taken = items.filter((i) => i.source !== "forgot" && !i.other_carries);
  // Only items that were ticked as packed, unless nothing was ticked at all.
  const shown = taken.some((i) => i.packed) ? taken.filter((i) => i.packed) : taken;
  return (
    <Review
      tripId={+id}
      trip={tripTitles(t.trip.name, t.trip.direction, t.legs).title}
      admin={await isAdmin()}
      early={t.trip.end_date > today()}
      reviewed={t.trip.status === "reviewed"}
      notes={t.trip.review_notes ?? ""}
      items={shown}
      forgot={items.filter((i) => i.source === "forgot")}
      categories={await categories()} activities={await options("activity")} activityNotes={await activityNotes()} washing={await laundryDays()}
    />
  );
}
