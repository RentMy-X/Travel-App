import Link from "next/link";
import Header from "@/components/Header";
import { sql } from "@/lib/db";
import { allModesOn } from "@/lib/trips";
import { fmtRange, iso, today } from "@/lib/dates";
import { MODE_LABEL, type Trip } from "@/lib/types";

export const dynamic = "force-dynamic";

const MODE_ICON: Record<string, string> = { air: "✈️", car: "🚙", motorcycle: "🏍️", moto_support: "🏍️🚙", mixed: "🔀" };

export default async function Home() {
  const all = await allModesOn();
  const trips = (await sql<(Trip & { packed: number; total: number })[]>`
    select t.*, (select count(*)::int from travel.trip_items i where i.trip_id = t.id and i.packed and not i.removed) as packed,
           (select count(*)::int from travel.trip_items i where i.trip_id = t.id and not i.removed) as total
    from travel.trips t
    where ${all} or t.mode in ('motorcycle', 'moto_support')
       or exists (select 1 from travel.legs l where l.trip_id = t.id and l.mode in ('motorcycle', 'moto_support'))
    order by t.start_date desc`).map((t) => ({ ...t, start_date: iso(t.start_date), end_date: iso(t.end_date) }));
  const t = today();
  const upcoming = trips.filter((x) => x.end_date >= t).reverse();
  const toReview = trips.filter((x) => x.end_date < t && x.status !== "reviewed");
  const past = trips.filter((x) => x.end_date < t && x.status === "reviewed");

  const row = (x: (typeof trips)[number], badge?: React.ReactNode) => (
    <li key={x.id}>
      <Link href={`/trips/${x.id}`} className="card flex items-center gap-3 active:bg-sand">
        <span className="text-2xl" title={MODE_LABEL[x.mode]}>{MODE_ICON[x.mode]}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{x.name}</span>
          <span className="muted block">{fmtRange(x.start_date, x.end_date)} · {x.kind}</span>
        </span>
        {badge}
      </Link>
    </li>
  );

  return (
    <>
      <Header title="My Trips" />
      <main className="mx-auto max-w-xl space-y-6 px-4 py-5">

        {toReview.length > 0 && (
          <section className="space-y-2">
            <h2 className="h2">Review these trips</h2>
            <p className="muted">Tell the app what you didn&apos;t use or forgot, so next time&apos;s list is better.</p>
            <ul className="space-y-2">
              {toReview.map((x) => row(x, <span className="rounded-full bg-sun-light px-2 py-1 text-xs font-medium text-sun">Review</span>))}
            </ul>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="h2">Coming up</h2>
          {upcoming.length === 0 ? (
            <p className="muted">No trips planned yet.</p>
          ) : (
            <ul className="space-y-2">
              {upcoming.map((x) =>
                row(x, x.total > 0 ? <span className="muted whitespace-nowrap">{x.packed}/{x.total}</span> : null),
              )}
            </ul>
          )}
        </section>

        {past.length > 0 && (
          <section className="space-y-2">
            <h2 className="h2">Past trips</h2>
            <ul className="space-y-2">{past.map((x) => row(x))}</ul>
          </section>
        )}
      </main>
    </>
  );
}
