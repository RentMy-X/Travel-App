import { notFound } from "next/navigation";
import SleepSteps from "@/components/SleepSteps";
import { daysBetween } from "@/lib/dates";
import { ASK_SLEEPING } from "@/lib/sleeping";
import { days, short } from "@/lib/tripSteps";
import { loadTrip, options } from "@/lib/trips";

/** Sleeping (while the app asks for it) and activities, from Trip Settings. */
export default async function Sleep({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, t = await loadTrip(+id);
  if (!t) notFound();
  return (
    <SleepSteps tripId={t.trip.id} activities={t.trip.activities} accommodations={await options("accommodation")} allActivities={await options("activity")}
      stays={!ASK_SLEEPING ? [] : t.stays.map((s) => ({ id: s.id, place: short(s.place.name), nights: days(daysBetween(s.check_in, s.check_out), "night"), accommodation: s.accommodation }))} />
  );
}
