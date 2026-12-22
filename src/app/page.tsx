import Link from "next/link";
import Header from "@/components/Header";
import CopyTrip from "@/components/CopyTrip";
import BikeIcon from "@/components/BikeIcon";
import DeleteTrip from "@/components/DeleteTrip";
import { sql } from "@/lib/db";
import { allModesOn, vehicles } from "@/lib/trips";
import { eachDay, fmtRange, iso, today } from "@/lib/dates";
import { MODE_LABEL, type Place, type Trip } from "@/lib/types";
import { tripTitles } from "@/lib/title";

export const dynamic = "force-dynamic";

const MODE_ICON: Record<string, string> = { air: "✈️", car: "🚙", motorcycle: "🏍️", moto_support: "🏍️🚙", mixed: "🔀" };

export default async function Home() {
  const all = await allModesOn();
  const trips = (await sql<(Trip & { packed: number; total: number; bike_id: number | null; support: boolean })[]>`
    select t.*,
           (select l.vehicle_id from travel.legs l where l.trip_id = t.id and l.mode in ('motorcycle', 'moto_support') order by l.seq limit 1) as bike_id,
           exists (select 1 from travel.legs l where l.trip_id = t.id and (l.mode = 'moto_support' or l.support_vehicle_id is not null)) as support, (select count(*)::int from travel.trip_items i where i.trip_id = t.id and i.packed and not i.removed) as packed,
           (select count(*)::int from travel.trip_items i where i.trip_id = t.id and not i.removed) as total
    from travel.trips t
    where ${all} or t.mode in ('motorcycle', 'moto_support')
       or exists (select 1 from travel.legs l where l.trip_id = t.id and l.mode in ('motorcycle', 'moto_support'))
    order by t.start_date desc`).map((t) => ({ ...t, start_date: iso(t.start_date), end_date: iso(t.end_date) }));
  const legRows = await sql<{ trip_id: number; from_place: Place; to_place: Place; day: string; mode: string; km: number | null }[]>`
    select trip_id, from_place, to_place, day::text as day, mode, (fuel->>'route_km')::int as km from travel.legs order by trip_id, seq`;
  const stayRows = await sql<{ trip_id: number; check_in: string; check_out: string }[]>`
    select trip_id, check_in::text as check_in, check_out::text as check_out from travel.stays`;
  // "1,234 km over 6 riding days, average 206 km per riding day, longest day 412 km" once every riding day has its route planned and every night a stop.
  const distanceLine = (x: (typeof trips)[number]) => {
    const road = legRows.filter((l) => String(l.trip_id) === String(x.id) && l.mode !== "air");
    const nights = eachDay(x.start_date, x.end_date).slice(0, -1);
    const stays = stayRows.filter((s) => String(s.trip_id) === String(x.id));
    const planned = road.length > 0 && road.every((l) => l.km != null) && nights.every((d) => stays.some((s) => s.check_in <= d && d < s.check_out));
    if (!planned) return ["Trip planning not completed yet"];
    const km = road.reduce((a, l) => a + Number(l.km), 0);
    const days = new Set(road.map((l) => l.day)).size;
    const n = (v: number) => Math.round(v).toLocaleString("en-US");
    const perDay = new Map<string, number>();
    for (const l of road) perDay.set(l.day, (perDay.get(l.day) ?? 0) + Number(l.km));
    return [
      `${n(km)} km over ${days} riding day${days === 1 ? "" : "s"}`,
      `average ${n(km / days)} km per riding day`,
      `longest day ${n(Math.max(...perDay.values()))} km`,
    ];
  };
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
            {x.support && <span className="text-lg leading-none">🚙</span>}
          </span>
        ) : (
          <span className="w-11 shrink-0 self-start text-center text-2xl" title={MODE_LABEL[x.mode]}>{MODE_ICON[x.mode]}</span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block break-words font-medium">{titles.get(String(x.id))!.title}</span>
          {titles.get(String(x.id))!.route && <span className="block text-sm text-ink/80">{titles.get(String(x.id))!.route}</span>}
          {extra(x) && <span className="block text-sm text-ink/80">{extra(x).replace(/^w/, "W")}</span>}
          <span className="muted block">{fmtRange(x.start_date, x.end_date)}</span>
          <span className="muted block text-sm">
            {distanceLine(x).map((part, i, all) => (
              <span key={i} className="whitespace-nowrap">{part}{i < all.length - 1 ? ", " : ""}</span>
            )).reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, " ", el] : [el]), [])}
          </span>
        </span>
        {badge}
      </Link>
      <span className="flex flex-col items-end gap-4">
        <CopyTrip id={x.id} name={titles.get(String(x.id))!.title} />
        <DeleteTrip id={x.id} name={titles.get(String(x.id))!.title} dates={fmtRange(x.start_date, x.end_date)} />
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
