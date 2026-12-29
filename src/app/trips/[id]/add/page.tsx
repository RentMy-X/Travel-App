import { notFound } from "next/navigation";
import AddDays, { type AddKind } from "@/components/AddDays";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import { addDays, daysBetween, fmtRange, isUndated, iso, today } from "@/lib/dates";
import { dayNo, short } from "@/lib/tripSteps";
import { rideArea } from "@/lib/pickArea";
import { fixedAround } from "@/lib/fixedDays";
import { loadTrip, options } from "@/lib/trips";

const TITLES: Record<AddKind, string> = { nights: "Stay longer somewhere", stop: "Add a stop on the way", extend: "Ride on after the last day", earlier: "Leave earlier" };

export default async function Add({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ do?: string; stop?: string }> }) {
  const { id } = await params;
  const q = await searchParams;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const { trip, legs, stays } = t;
  const start = iso(trip.start_date), end = iso(trip.end_date), base = `/trips/${id}/add`;
  const home = legs.length ? short(legs[0].from_place.name) : "", last = legs.length ? short(legs[legs.length - 1].to_place.name) : "";
  const kind = q.do && q.do in TITLES ? (q.do as AddKind) : null;

  if (kind) {
    const nightsAt = (l: (typeof legs)[number]) => {
      const st = stays.find((x) => x.check_in === l.day && x.place.name === l.to_place.name);
      return st ? daysBetween(st.check_in, st.check_out) : 0;
    };
    // Places on fixed days that move when the trip ends later or starts earlier. Extra nights in a place itself don't move it.
    const around = (l: (typeof legs)[number], there: boolean) => {
      const f = fixedAround(t, there ? { day: addDays(l.day, 1) } : l);
      return { after: f.after, before: there ? fixedAround(t, l).before : f.before };
    };
    return (
      <>
        <ScreenHead back={base} title={TITLES[kind]} sub={fmtRange(start, end)} />
        <Screen>
          <AddDays kind={kind} firstStopId={legs.find((l) => String(l.id) === q.stop)?.id} tripId={trip.id} start={start} end={end} today={today()} accommodations={await options("accommodation")}
            stops={legs.map((l) => ({ legId: l.id, label: dayNo(start, l.day), place: short(l.to_place.name), nights: nightsAt(l), ...around(l, true) }))}
            departures={legs.map((l) => ({ legId: l.id, label: dayNo(start, l.day), place: `${short(l.from_place.name)} to ${short(l.to_place.name)}`, nights: 0, area: rideArea(l), ...around(l, false) }))}
            endPlace={last} home={legs.length && home !== last ? legs[0].from_place : null} firstStop={legs.length ? short(legs[0].to_place.name) : ""} />
        </Screen>
      </>
    );
  }
  return (
    <>
      <ScreenHead back={`/trips/${id}`} title="Add to this trip" sub={fmtRange(start, end)} />
      <Screen className="">
        <RowLink href={`${base}?do=nights`} icon="bed" title={TITLES.nights} sub="Extra nights at one of your stops" />
        <RowLink href={`${base}?do=stop`} icon="flag" title={TITLES.stop} sub="A new place to sleep between two stops" />
        <RowLink href={`${base}?do=extend`} icon="route" title={TITLES.extend} sub={`Your trip currently ends ${last === home ? `at home, in ${home}` : `in ${last}`}`} />
        {!isUndated(start) && <RowLink href={`${base}?do=earlier`} icon="cal" title={TITLES.earlier} sub="Extra time at your first stop" />}
      </Screen>
    </>
  );
}
