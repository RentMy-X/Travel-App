import { redirect } from "next/navigation";
import FixedMark from "@/components/FixedMark";
import PickArea from "@/components/PickArea";
import { rideArea } from "@/lib/pickArea";
import RestDay from "@/components/RestDay";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import { iso, tripDay } from "@/lib/dates";
import { dayNo, days, laterEnds, restRuns, restTitle, short } from "@/lib/tripSteps";
import { stayDays } from "@/lib/fixedDays";
import { homeReach, reachOf } from "@/lib/limits";
import { dayLimits, loadTrip } from "@/lib/trips";

/** The rest days before a ride: stay, or ride on one of them after all. */
export default async function Rest({ params }: { params: Promise<{ id: string; leg: string }> }) {
  const { id, leg } = await params;
  const t = await loadTrip(+id);
  const run = t && restRuns(t).find((r) => String(r.next.id) === leg);
  if (!t || !run) redirect(`/trips/${id}`);
  const start = iso(t.trip.start_date);
  const j = t.legs.findIndex((l) => l.id === run.next.id);
  // As far as the bike goes in a day at its normal pace. Riding on takes another road, so twisty road on the present one doesn't count.
  const { fuel } = run.next, lim = (await dayLimits())({ ...run.next, fuel: fuel && { ...fuel, twisty_km: 0 } }), reach = reachOf(lim), homeTo = homeReach(lim);
  const place = short(run.after.to_place.name);
  const stay = t.stays.find((s) => s.check_in === run.after.day && s.place.name === run.after.to_place.name);
  return (
    <>
      <ScreenHead back={`/trips/${id}`} title={restTitle(place)} sub={days(run.days.length)} />
      <Screen>
        {stay && <FixedMark key={`${stay.fixed}`} stayId={stay.id} place={place} days={stayDays(start, stay.check_in, stay.check_out)} on={stay.fixed} />}
        {run.days.map((d) => (
          <section key={d} className="border-t border-line pt-3">
            <p className="text-[17px] font-semibold">{tripDay(start, d).replace(" · ", ", ").replace(/, (\d)/, " $1")}</p>
            <p className="muted">No riding, or local riding only.</p>
            {run.next.mode !== "air" && (
              <PickArea {...rideArea(run.next)}><RestDay legId={run.next.id} day={d} dayLabel={dayNo(start, d).toLowerCase()}
                stops={laterEnds(t, j, d, true).filter((x) => x.place.name === run.next.to_place.name || x.km <= (x.home ? homeTo : reach))} /></PickArea>
            )}
          </section>
        ))}
        <RowLink href={`/trips/${id}/add?do=nights&stop=${run.after.id}`} icon="bed" title={`Stay longer in ${place}`} sub="Add extra nights" />
      </Screen>
    </>
  );
}
