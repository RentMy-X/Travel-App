import UnitsProvider from "@/components/UnitsProvider";
import Link from "next/link";
import Icon from "@/components/Icon";
import OpenToday from "@/components/OpenToday";
import { RowBody, Screen, ScreenHead } from "@/components/Screen";
import TripMenu from "@/components/TripMenu";
import CopyTrip from "@/components/CopyTrip";
import BikeIcon, { VanIcon } from "@/components/BikeIcon";
import DeleteTrip from "@/components/DeleteTrip";
import { sql } from "@/lib/db";
import { fixSavedNames } from "@/lib/savedNames";
import { allModesOn, dayLimits, vehicles } from "@/lib/trips";
import { daysBetween, fmtRange, fmtRangeDays, isUndated, iso, today } from "@/lib/dates";
import { MODE_LABEL, type Leg, type Place, type Stay, type Trip } from "@/lib/types";
import { tripTitles } from "@/lib/title";
import { nextStep } from "@/lib/tripSteps";
import BetaBox, { BetaRow } from "@/components/BetaBox";
import { NotTester } from "@/components/BetaBar";
import { myTest } from "@/lib/beta";
import SortTrips from "@/components/SortTrips";
import { DEFAULT_SORT, isTripSort, sortTrips } from "@/lib/sortTrips";
import ThanksBox from "@/components/ThanksBox";
import QuestionBox from "@/components/QuestionBox";
import TipsWaiting from "@/components/TipRows";
import { me, rider } from "@/lib/riders";
import { redirect } from "next/navigation";
import { units } from "@/lib/myUnits";

export const dynamic = "force-dynamic";

// Copy a trip: hidden for now (Jesse, Dec 22: "leave it for future"). The code stays; set to true to bring it back.
const SHOW_COPY = false;

const MODE_ICON: Record<string, string> = { air: "✈️", car: "🚙", motorcycle: "🏍️", moto_support: "🏍️🚙", mixed: "🔀" };

export default async function Home() {
  const u = await units();
  // A new rider first gets the Beta notice, a first bike and the offer of the tour.
  if ((await rider()).welcome !== "done") redirect("/welcome");
  await fixSavedNames();
  const all = await allModesOn();
  const rows = (await sql<(Trip & { bike_id: number | null; support: boolean; versions: number; planned_at: Date; edited_at: Date; km: number | null })[]>`
    select t.*,
           (select l.vehicle_id from travel.legs l where l.trip_id = t.id and l.mode in ('motorcycle', 'moto_support') order by l.seq limit 1) as bike_id,
           exists (select 1 from travel.legs l where l.trip_id = t.id and (l.mode = 'moto_support' or l.support_vehicle_id is not null)) as support,
           (select count(*)::int from travel.trips n where coalesce(n.family_id, n.id) = coalesce(t.family_id, t.id)) as versions,
           (select min(n.created_at) from travel.trips n where coalesce(n.family_id, n.id) = coalesce(t.family_id, t.id)) as planned_at,
           greatest(t.created_at, (select s.value::timestamptz from travel.settings s where s.rider_id = t.rider_id and s.key = 'edited:' || t.id)) as edited_at,
           -- The trip's distance, once every riding day has its route.
           (select case when bool_and(l.fuel->>'route_km' is not null) then sum((l.fuel->>'route_km')::numeric)::float8 end from travel.legs l where l.trip_id = t.id and l.mode <> 'air') as km
    from travel.trips t
    where t.rider_id = ${await me()} and not exists (select 1 from travel.trips n where coalesce(n.family_id, n.id) = coalesce(t.family_id, t.id) and n.version > t.version)
      and (${all} or t.mode in ('motorcycle', 'moto_support')
       or exists (select 1 from travel.legs l where l.trip_id = t.id and l.mode in ('motorcycle', 'moto_support')))
    order by t.start_date desc`).map((t) => ({ ...t, start_date: iso(t.start_date), end_date: iso(t.end_date) }));
  const legRows = await sql<{ trip_id: number; from_place: Place; to_place: Place }[]>`
    select trip_id, from_place, to_place from travel.legs where rider_id = ${await me()} order by trip_id, seq`;
  const titles = new Map(rows.map((x) => [String(x.id), tripTitles(x.name, x.direction, legRows.filter((l) => String(l.trip_id) === String(x.id)))]));
  const trips = rows.map((x) => ({ ...x, title: titles.get(String(x.id))!.title }));
  const [saved] = await sql<{ value: string }[]>`select value from travel.settings where rider_id = ${await me()} and key = 'trip_sort'`;
  const by = isTripSort(saved?.value) ? saved.value : DEFAULT_SORT;
  const t = today();
  // Shown after the name: the bike when there is more than one to choose from, and a support vehicle if there is one.
  const bikes = (await vehicles()).filter((v) => v.kind === "motorcycle");
  const extra = (x: { bike_id: number | null; support: boolean }) => {
    const bike = bikes.length > 1 ? bikes.find((b) => String(b.id) === String(x.bike_id))?.name : undefined;
    const parts = [bike, x.support ? "with support vehicle" : undefined].filter(Boolean);
    return parts.join(" ");
  };
  const now = trips.filter((x) => x.start_date <= t && x.end_date >= t).reverse();
  const upcoming = sortTrips(trips.filter((x) => x.start_date > t), by);
  // By leaving date, the trips without dates have their own heading.
  const coming = by === "date" ? upcoming.filter((x) => !isUndated(x.start_date)) : upcoming, undated = upcoming.slice(coming.length);
  const past = sortTrips(trips.filter((x) => x.end_date < t), by, true);
  const toReview = past.filter((x) => x.status !== "reviewed").length;

  // The next step on each card needs the whole plan of the trips still to come (past trips only need the review).
  const live = [...now, ...upcoming].map((x) => x.id);
  const legs = live.length ? (await sql<Leg[]>`select * from travel.legs where trip_id in ${sql(live)} order by trip_id, seq`).map((l) => ({ ...l, day: iso(l.day) })) : [];
  const stays = live.length ? (await sql<Stay[]>`select * from travel.stays where trip_id in ${sql(live)} order by trip_id, seq`).map((s) => ({ ...s, check_in: iso(s.check_in), check_out: iso(s.check_out) })) : [];
  const limitOf = await dayLimits(), test = await myTest();
  const stepOf = (x: (typeof trips)[number]) => {
    const own = <T extends { trip_id: number }>(rows: T[]) => rows.filter((r) => String(r.trip_id) === String(x.id));
    return nextStep({ trip: x, legs: own(legs), stays: own(stays) }, limitOf, t, u);
  };

  const card = (x: (typeof trips)[number]) => {
    const { title, route } = titles.get(String(x.id))!;
    const step = stepOf(x);
    // Nothing to decide: a trip with dates counts down; a trip without has no line at all.
    const until = daysBetween(t, x.start_date);
    const line = step?.line ?? (x.end_date < t ? "Reviewed" : isUndated(x.start_date) ? "" : until === 1 ? "Leaving tomorrow" : `Leaving in ${until} days`);
    const bike = bikes.find((b) => String(b.id) === String(x.bike_id));
    return (
      <li key={x.id} className="rounded-[18px] border border-line">
        <div className="relative px-4 pt-4 pb-3">
          <Link href={`/trips/${x.id}`} className="flex gap-3.5">
            {x.bike_id ? (
              <span className="flex w-[52px] shrink-0 flex-col items-center gap-1.5" title={MODE_LABEL[x.mode]}>
                <BikeIcon kind={bike?.icon} color={bike?.icon_color ?? "orange"} className="h-[33px] w-[52px]" />
                {x.support && <VanIcon className="h-[30px] w-12" />}
              </span>
            ) : (
              <span className="w-[52px] shrink-0 text-center text-2xl" title={MODE_LABEL[x.mode]}>{MODE_ICON[x.mode]}</span>
            )}
            <span className="min-w-0 flex-1">
              <b className="block pr-9 text-xl leading-tight break-words">{title}</b>
              {route && <span className="mt-0.5 block leading-snug">{route}</span>}
              <span className="block text-[15px] leading-snug text-muted">{fmtRangeDays(x.start_date, x.end_date, x.suggest_stops)}</span>
              {by === "distance" && x.km !== null && <span className="block text-[15px] leading-snug font-bold">{u.d(Math.round(x.km), true)}</span>}
              {extra(x) && <span className="block text-[15px] leading-snug text-muted">{extra(x).replace(/^w/, "W")}</span>}
            </span>
          </Link>
          <TripMenu name={title}>
            {SHOW_COPY && <CopyTrip id={x.id} name={title} />}
            <DeleteTrip id={x.id} name={title} dates={fmtRange(x.start_date, x.end_date)} versions={x.versions} />
          </TripMenu>
        </div>
        {line && <Link href={x.start_date <= t && x.end_date >= t ? `/trips/${x.id}/today` : `/trips/${x.id}`}
          className={`flex min-h-12 items-center justify-between gap-3 border-t border-line px-4 py-2 font-semibold ${step?.todo ? "text-sea-dark" : ""}`}>
          <span>{line}</span><Icon name="next" size={18} />
        </Link>}
      </li>
    );
  };

  return (
    <UnitsProvider choice={u.choice}>
      <ScreenHead title="My Trips" />
      <Screen className="space-y-5">
        <QuestionBox />
        <TipsWaiting />
        <ThanksBox />
        <BetaBox test={test} />
        <NotTester out={(await rider()).betaOut} />
        {now.length > 0 && (
          <section className="space-y-2.5">
            <OpenToday href={`/trips/${now[0].id}/today`} />
            <h2 className="h2">Happening now</h2>
            <ul className="space-y-3.5">{now.map(card)}</ul>
          </section>
        )}
        {(upcoming.length > 1 || past.length > 1) && <SortTrips now={by} />}
        <section className="space-y-2.5">
          {now.length > 0 && (coming.length > 0 || !upcoming.length) && <h2 className="h2">Coming up</h2>}
          {!trips.length ? (
            <Link href="/trips/new" className="block rounded-[18px] bg-sand p-[18px]">
              <h2 className="text-[22px] leading-tight font-bold">Where do you want to go first?</h2>
              <p className="mt-1 leading-snug">You need a start and a destination. Dates can wait.</p>
            </Link>
          ) : upcoming.length === 0 ? <p className="text-muted">No trips planned yet. Tap Plan a Trip below to start one.</p> : coming.length > 0 && <ul className="space-y-3.5">{coming.map(card)}</ul>}
          {undated.length > 0 && <h2 className={`h2 ${coming.length ? "pt-2.5" : ""}`}>No dates yet</h2>}
          {undated.length > 0 && <ul className="space-y-3.5">{undated.map(card)}</ul>}
        </section>
        {test?.offer && <BetaRow test={test} />}
        {past.length > 0 && (
          <details className="group border-b border-line">
            <summary className="row cursor-pointer list-none">
              <RowBody title="Past trips" sub={`${past.length} trip${past.length === 1 ? "" : "s"}${toReview ? `, ${toReview} to review` : ""}`} right={<Icon name="next" size={18} className="text-[#8a8d90] transition group-open:rotate-90" />} />
            </summary>
            <ul className="space-y-3.5 pt-1 pb-5">{past.map(card)}</ul>
          </details>
        )}
      </Screen>
    </UnitsProvider>
  );
}
