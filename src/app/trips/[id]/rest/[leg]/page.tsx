import { redirect } from "next/navigation";
import RestDay from "@/components/RestDay";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import { iso, tripDay } from "@/lib/dates";
import { dayNo, days, laterEnds, restRuns, short } from "@/lib/tripSteps";
import { dayLimits, loadTrip } from "@/lib/trips";

/** The rest days before a ride: stay, or ride on one of them after all. */
export default async function Rest({ params }: { params: Promise<{ id: string; leg: string }> }) {
  const { id, leg } = await params;
  const t = await loadTrip(+id);
  const run = t && restRuns(t).find((r) => String(r.next.id) === leg);
  if (!t || !run) redirect(`/trips/${id}`);
  const start = iso(t.trip.start_date);
  const j = t.legs.findIndex((l) => l.id === run.next.id);
  // As far as the bike goes in a day at its normal pace.
  const lim = (await dayLimits())(run.next), reach = lim.longKm ?? lim.km;
  const place = short(run.after.to_place.name);
  return (
    <>
      <ScreenHead back={`/trips/${id}`} title={`Rest in ${place}`} sub={days(run.days.length, "rest day")} />
      <Screen>
        {run.days.map((d) => (
          <section key={d} className="border-t border-line pt-3">
            <p className="text-[17px] font-semibold">{tripDay(start, d).replace(" · ", ", ").replace(/, (\d)/, " $1")}</p>
            <p className="muted">No riding, or local riding only.</p>
            {run.next.mode !== "air" && (
              <RestDay legId={run.next.id} day={d} dayLabel={dayNo(start, d).toLowerCase()}
                stops={laterEnds(t, j, d, true).filter((x) => x.place.name === run.next.to_place.name || x.km <= reach)} />
            )}
          </section>
        ))}
        <RowLink href={`/trips/${id}/add?do=nights&stop=${run.after.id}`} icon="bed" title={`Stay longer in ${place}`} sub="Add extra nights" />
      </Screen>
    </>
  );
}
