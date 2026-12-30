import { notFound } from "next/navigation";
import { ScreenHead } from "@/components/Screen";
import TripMap from "@/components/TripMap";
import { fmtRange, isUndated } from "@/lib/dates";
import { tripTitles } from "@/lib/title";
import { tripMap } from "@/lib/tripMap";
import { days } from "@/lib/tripSteps";
import { loadTrip } from "@/lib/trips";

/** The whole trip on one map, all days, with the towns it sleeps in (Jesse, Dec 30). Fills the screen: no scrolling, moving a finger moves the map. */
export default async function WholeTrip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const map = tripMap(t), { trip } = t;
  const stops = `${days(map.nights.length, "overnight stop")}`;
  return (
    <div className="fixed inset-x-0 top-[var(--beta-h)] bottom-[calc(var(--trip-bar-h)+env(safe-area-inset-bottom))] flex flex-col bg-paper">
      <ScreenHead back={`/trips/${id}`} title={tripTitles(trip.name, trip.direction, t.legs).title} sub={isUndated(trip.start_date) ? stops : `${fmtRange(trip.start_date, trip.end_date)}, ${stops}`} />
      <TripMap {...map} />
    </div>
  );
}
