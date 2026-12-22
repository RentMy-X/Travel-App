import Link from "next/link";
import Header from "@/components/Header";
import CopyTrip from "@/components/CopyTrip";
import BikeIcon, { VanIcon } from "@/components/BikeIcon";
import DeleteTrip from "@/components/DeleteTrip";
import { sql } from "@/lib/db";
import { allModesOn, vehicles } from "@/lib/trips";
import { fmtRange, fmtRangeDays, iso, today } from "@/lib/dates";
import { MODE_LABEL, type Place, type Trip } from "@/lib/types";
import { tripTitles } from "@/lib/title";
import { distanceParts } from "@/lib/distance";
import DistanceLine from "@/components/DistanceLine";

export const dynamic = "force-dynamic";

// Copy a trip: hidden for now (Jesse, Dec 22: "leave it for future"). The code stays; set to true to bring it back.
const SHOW_COPY = false;

const MODE_ICON: Record<string, string> = { air: "✈️", car: "🚙", motorcycle: "🏍️", moto_support: "🏍️🚙", mixed: "🔀" };

export default async function Home() {
  const all = await allModesOn();
  const trips = (await sql<(Trip & { packed: number; total: number; bike_id: number | null; support: boolean; versions: number })[]>`
    select t.*,
           (select l.vehicle_id from travel.legs l where l.trip_id = t.id and l.mode in ('motorcycle', 'moto_support') order by l.seq limit 1) as bike_id,
           exists (select 1 from travel.legs l where l.trip_id = t.id and (l.mode = 'moto_support' or l.support_vehicle_id is not null)) as support, (select count(*)::int from travel.trip_items i where i.trip_id = t.id and i.packed and not i.removed) as packed,
           (select count(*)::int from travel.trip_items i where i.trip_id = t.id and not i.removed) as total,
           (select count(*)::int from travel.trips n where coalesce(n.family_id, n.id) = coalesce(t.family_id, t.id)) as versions
    from travel.trips t
    where not exists (select 1 from travel.trips n where coalesce(n.family_id, n.id) = coalesce(t.family_id, t.id) and n.version > t.version)
      and (${all} or t.mode in ('motorcycle', 'moto_support')
       or exists (select 1 from travel.legs l where l.trip_id = t.id and l.mode in ('motorcycle', 'moto_support')))
    order by t.start_date desc`).map((t) => ({ ...t, start_date: iso(t.start_date), end_date: iso(t.end_date) }));
  const legRows = await sql<{ trip_id: number; from_place: Place; to_place: Place; day: string; mode: string; km: number | null }[]>`
    select trip_id, from_place, to_place, day::text as day, mode, (fuel->>'route_km')::int as km from travel.legs order by trip_id, seq`;
  const stayRows = await sql<{ trip_id: number; check_in: string; check_out: string }[]>`
    select trip_id, check_in::text as check_in, check_out::text as check_out from travel.stays`;
  const distanceLine = (x: (typeof trips)[number]) => distanceParts(
    legRows.filter((l) => String(l.trip_id) === String(x.id)),
    stayRows.filter((s) => String(s.trip_id) === String(x.id)), x.start_date, x.end_date);
  const titles = new Map(trips.map((x) => [String(x.id), tripTitles(x.name, x.direction, legRows.filter((l) => String(l.trip_id) === String(x.id)))]));
  const t = today();
  // Shown after the name: the bike when there is more than one to choose from, and a support vehicle if there is one.
  const bikes = (await vehicles()).filter((v) => v.kind === "motorcycle");
  const extra = (x: { bike_id: number | null; support: boolean }) => {
    const bike = bikes.length > 1 ? bikes.find((b) => String(b.id) === String(x.bike_id))?.name : undefined;
    const parts = [bike, x.support ? "with support vehicle" : undefined].filter(Boolean);
    return parts.join(" ");
  };
  const now = trips.filter((x) => x.start_date <= t && x.end_date >= t).reverse();
  const upcoming = trips.filter((x) => x.start_date > t).reverse();
  const past = trips.filter((x) => x.end_date < t);
  const toReview = past.filter((x) => x.status !== "reviewed").length;

  const row = (x: (typeof trips)[number], badge?: React.ReactNode) => (
    <li key={x.id} className="card flex items-center gap-2 active:bg-sand">
      <Link href={`/trips/${x.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        {x.bike_id ? (
          <span className="flex w-11 shrink-0 flex-col items-center self-start" title={MODE_LABEL[x.mode]}>
            <BikeIcon kind={bikes.find((b) => String(b.id) === String(x.bike_id))?.icon} color={bikes.find((b) => String(b.id) === String(x.bike_id))?.icon_color ?? "orange"} className="h-7 w-11" />
            {x.support && <VanIcon className="mt-1 h-7 w-11" />}
          </span>
        ) : (
          <span className="w-11 shrink-0 self-start text-center text-2xl" title={MODE_LABEL[x.mode]}>{MODE_ICON[x.mode]}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium">{titles.get(String(x.id))!.title}</span>
          {titles.get(String(x.id))!.route && <span className="block text-sm text-ink/80">{titles.get(String(x.id))!.route}</span>}
          {extra(x) && <span className="block text-sm text-ink/80">{extra(x).replace(/^w/, "W")}</span>}
          <span className="muted block">{fmtRangeDays(x.start_date, x.end_date)}</span>
          <DistanceLine parts={distanceLine(x)} />
        </span>
        {badge}
      </Link>
      <span className="flex flex-col items-end gap-4">
        {SHOW_COPY && <CopyTrip id={x.id} name={titles.get(String(x.id))!.title} />}
        <DeleteTrip id={x.id} name={titles.get(String(x.id))!.title} dates={fmtRange(x.start_date, x.end_date)} versions={x.versions} />
      </span>
    </li>
  );

  return (
    <>
      <Header title="My Trips" />
      <main className="mx-auto max-w-xl space-y-6 px-4 py-5">
        {now.length > 0 && (
          <section className="space-y-2">
            <h2 className="h2">Happening now</h2>
            <ul className="space-y-2">
              {now.map((x) => row(x))}
            </ul>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="h2">Coming up</h2>
          {upcoming.length === 0 ? (
            <p className="muted">No trips planned yet.</p>
          ) : (
            <ul className="space-y-2">
              {upcoming.map((x) => row(x))}
            </ul>
          )}
        </section>

        {past.length > 0 && (
          <details className="group space-y-2">
            <summary className="h2 cursor-pointer list-none">
              <span className="inline-block transition group-open:rotate-90">▸</span> Past trips ({past.length}{toReview ? `, ${toReview} to review` : ""})
            </summary>
            <ul className="mt-2 space-y-2">
              {past.map((x) => row(x, x.status !== "reviewed" ? <span className="rounded-full bg-sun-light px-2 py-1 text-xs font-medium text-sun">Review</span> : null))}
            </ul>
          </details>
        )}
      </main>
    </>
  );
}
