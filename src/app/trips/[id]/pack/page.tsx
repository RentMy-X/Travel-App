import { notFound } from "next/navigation";
import PackList from "@/components/PackList";
import { sql } from "@/lib/db";
import { tripWithWeather } from "@/lib/tripview";
import { categories, hasSupport, involvesBike, rarelyUsed, tripItems, tripModes } from "@/lib/trips";
import { fmtRange, isUndated, iso } from "@/lib/dates";
import { tripTitles } from "@/lib/title";
import { RowBody, Screen, ScreenHead } from "@/components/Screen";
import Icon from "@/components/Icon";

export default async function Pack({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await tripWithWeather(+id);
  if (!t) notFound();
  const items = await tripItems(+id);
  const modes = tripModes(t.trip, t.legs);
  const notes = await sql<{ id: number; name: string; start_date: string; end_date: string; review_notes: string }[]>`
    select t.id, t.name, t.start_date, t.end_date, t.review_notes from travel.trips t
    where t.id <> ${+id} and t.review_notes is not null
      and (t.kind = ${t.trip.kind} or t.mode = any(${[...modes, t.trip.mode]}::text[]))
    order by t.start_date desc limit 5`;

  const lows = t.weather.filter((w) => w.tmin != null).map((w) => w.tmin!), highs = t.weather.filter((w) => w.tmax != null).map((w) => w.tmax!);
  return (
    <>
      <ScreenHead back={`/trips/${id}`} title="Packing list" sub={tripTitles(t.trip.name, t.trip.direction, t.legs).title} />
      <Screen>
        {!items.some((i) => i.packed) && (
          <p className="text-[15px] leading-snug text-muted">
            Built from what you packed before for trips like this. Tick what is packed and add what is missing.
            {items.length < 15 && " The first trips need the most input; it gets shorter from here."}
          </p>
        )}
        {notes.length > 0 && (
          <details className="group rounded-[14px] bg-sun-light px-3.5">
            <summary className="row cursor-pointer list-none !border-0 active:!bg-transparent">
              <RowBody title="Notes from similar trips" sub={`${notes.length} trip${notes.length === 1 ? "" : "s"}`} right={<Icon name="next" size={18} className="transition group-open:rotate-90" />} />
            </summary>
            <ul className="space-y-3 pb-3.5">
              {notes.map((n) => (
                <li key={n.id}>
                  <span className="font-semibold">{n.name || "Unnamed trip"}</span> <span className="muted">{fmtRange(iso(n.start_date), iso(n.end_date))}</span>
                  <p className="whitespace-pre-line">{n.review_notes}</p>
                </li>
              ))}
            </ul>
          </details>
        )}
        <PackList
          tripId={+id}
          kind={t.trip.kind}
          group={!!t.trip.is_group}
          undated={isUndated(t.trip.start_date)}
          support={hasSupport(t.trip, t.legs)}
          bike={involvesBike(t.trip, t.legs)}
          items={items.map((i) => ({ ...i, hint: rarelyUsed(i) }))}
          categories={await categories()}
          clothing={lows.length && highs.length ? `${Math.min(...lows)}–${Math.max(...highs)}°` : undefined}
        />
      </Screen>
    </>
  );
}
