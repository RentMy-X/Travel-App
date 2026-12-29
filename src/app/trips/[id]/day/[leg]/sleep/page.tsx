import { redirect } from "next/navigation";
import { Screen } from "@/components/Screen";
import { Stepped, StepScreenHead } from "@/components/Steps";
import PickArea from "@/components/PickArea";
import { rideArea } from "@/lib/pickArea";
import SleepOver from "@/components/SleepOver";
import { daysBetween, iso, today } from "@/lib/dates";
import { dayContext, dayNo, short } from "@/lib/tripSteps";
import { dayLimits, loadTrip, options } from "@/lib/trips";

/** Sleep over on the way: splits one riding day in two. */
export default async function Sleep({ params, searchParams }: {
  params: Promise<{ id: string; leg: string }>; searchParams: Promise<{ name?: string; lat?: string; lon?: string; km?: string }>;
}) {
  const { id, leg: legId } = await params;
  const q = await searchParams;
  const t = await loadTrip(+id);
  const c = t && dayContext(t, legId);
  if (!t || !c) redirect(`/trips/${id}`);
  const { leg, start } = c;
  const lat = Number(q.lat), lon = Number(q.lon), km = Number(q.km);
  const first = q.name && q.lat && q.lon && Number.isFinite(lat) && Number.isFinite(lon) ? { name: q.name, lat, lon, km: km > 0 ? km : undefined } : null;
  return (
    <Stepped>
      <StepScreenHead back={`/trips/${id}/day/${leg.id}`} title="Add a night on the way" sub={`${dayNo(start, leg.day)}, ${short(leg.from_place.name)} to ${short(leg.to_place.name)}`} />
      <Screen>
        <PickArea {...rideArea(leg)}><SleepOver legId={leg.id} trip={`/trips/${id}`} from={short(leg.from_place.name)} to={short(leg.to_place.name)} dayNumber={daysBetween(start, leg.day) + 1}
          routeKm={leg.fuel?.route_km ?? null} dayKm={(await dayLimits())(leg, true).km} stops={leg.fuel?.stops ?? []} first={first} laterStays={c.laterStays}
          earlierStays={c.earlierStays} accommodations={await options("accommodation")} tripStart={start} tripEnd={iso(t.trip.end_date)} today={today()} fixed={c.fixed.after} canStart={c.canStart} /></PickArea>
      </Screen>
    </Stepped>
  );
}
