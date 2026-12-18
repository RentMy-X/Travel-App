import { notFound } from "next/navigation";
import PackList from "@/components/PackList";
import { sql } from "@/lib/db";
import { tripWithWeather } from "@/lib/tripview";
import { categories, hasSupport, involvesBike, rarelyUsed, tripItems, tripModes } from "@/lib/trips";
import { fmtRange, iso } from "@/lib/dates";

export default async function Pack({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ new?: string }> }) {
  const { id } = await params;
  const isNew = (await searchParams).new === "1";
  const t = await tripWithWeather(+id);
  if (!t) notFound();
  const items = await tripItems(+id);
  const modes = tripModes(t.trip, t.legs);
  const notes = await sql<{ id: number; name: string; start_date: string; end_date: string; review_notes: string }[]>`
    select t.id, t.name, t.start_date, t.end_date, t.review_notes from travel.trips t
    where t.id <> ${+id} and t.review_notes is not null
      and (t.kind = ${t.trip.kind} or t.mode = any(${[...modes, t.trip.mode]}::text[]))
    order by t.start_date desc limit 5`;

  return (
    <>
      {isNew && (
        <section className="card space-y-2 border-sea bg-sand">
          <h2 className="h2">Trip created. What&apos;s missing?</h2>
          <p className="text-sm">
            This list was built from what you&apos;ve packed before for trips like this. Add anything else you need below, and choose whether to remember it.
            {items.length < 15 && " The first trips need the most input; it gets shorter from here."}
          </p>
        </section>
      )}
      {notes.length > 0 && (
        <section className="card space-y-2 border-sun bg-sun-light">
          <h2 className="h2">Notes from similar trips</h2>
          <ul className="space-y-2 text-sm">
            {notes.map((n) => (
              <li key={n.id}>
                <span className="font-medium">{n.name}</span> <span className="muted">({fmtRange(iso(n.start_date), iso(n.end_date))})</span>
                <p className="whitespace-pre-line">{n.review_notes}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <PackList
        tripId={+id}
        kind={t.trip.kind}
        support={hasSupport(t.trip, t.legs)}
        bike={involvesBike(t.trip, t.legs)}
        items={items.map((i) => ({ ...i, hint: rarelyUsed(i) }))}
        categories={await categories()}
      />
    </>
  );
}
