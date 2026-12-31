import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteTrip, deleteTripVersion, refreshWeather, resetTrip } from "@/app/actions";
import ActionButton from "@/components/ActionButton";
import SavePdf from "@/components/SavePdf";
import Icon from "@/components/Icon";
import { RowBody, RowLink, Screen, ScreenHead } from "@/components/Screen";
import NewTowns from "@/components/NewTowns";
import TripDetails, { DetailRows } from "@/components/TripDetails";
import TripTotals, { TripSub } from "@/components/TripTotals";
import { daysBetween, fmtDay, fmtRange, fmtRangeDays, isUndated, iso, MONTHS, today, tripDay } from "@/lib/dates";
import { sql } from "@/lib/db";
import { stopsOf } from "@/lib/switchStops";
import { haversineKm } from "@/lib/geo";
import { gravelKm, unknownKm } from "@/lib/gravel";
import { canChoose, roadLike } from "@/lib/roads";
import { movesTowns, mustReplan, savesDays } from "@/lib/newTowns";
import { days, newTownsStep, short } from "@/lib/tripSteps";
import { tripTitles } from "@/lib/title";
import { paceKm } from "@/lib/limits";
import { camps } from "@/lib/packing";
import { dayLimits, riderLevel, vehicles } from "@/lib/trips";
import { tripWithWeather } from "@/lib/tripview";
import { FORECAST_DAYS, weatherEmoji } from "@/lib/weather";
import { me } from "@/lib/riders";
import { units } from "@/lib/myUnits";

const chevron = <Icon name="next" size={18} className="text-[#8a8d90] transition group-open:rotate-90" />;

/** Everything about the trip that isn't a day: totals, name, dates, bike, sleeping, weather, clothing, PDF, versions and delete. */
export default async function Details({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ edit?: string }> }) {
  const u = await units();
  const { id } = await params;
  const { edit } = await searchParams;
  const t = await tripWithWeather(+id);
  if (!t) notFound();
  const { trip, legs, stays, weather, weatherError, clothing } = t;
  const start = iso(trip.start_date), end = iso(trip.end_date);
  const limitOf = await dayLimits();
  const vs = await vehicles();
  // Versions (Reset): every version of this trip, oldest first.
  const versions = await sql<{ id: number; version: number; start_date: string; end_date: string }[]>`
    select id, version, start_date::text as start_date, end_date::text as end_date from travel.trips
    where rider_id = ${await me()} and coalesce(family_id, id) = (select coalesce(family_id, id) from travel.trips where id = ${trip.id}) order by version`;
  const vNo = versions.findIndex((v) => String(v.id) === String(trip.id)) + 1;
  // What Reset would keep: start, end and the furthest point from the start.
  const resetPlan = (() => {
    if (!legs.length) return null;
    const s0 = legs[0].from_place, e0 = legs[legs.length - 1].to_place;
    const d = (p: { lat: number; lon: number }) => haversineKm([s0.lat, s0.lon], [p.lat, p.lon]);
    const far = legs.map((l) => l.to_place).reduce((a, b) => (d(b) > d(a) ? b : a), e0);
    const two = d(e0) < 3 && d(far) >= 3;
    return { route: (two ? [s0, far, e0] : [s0, e0]).map((p) => short(p.name)).join(" to "), days: two ? 2 : 1 };
  })();
  const bikeLegs = legs.filter((l) => l.mode === "motorcycle" || l.mode === "moto_support");
  const gravel = bikeLegs.some((l) => gravelKm(l.fuel?.surface) + unknownKm(l.fuel?.surface) > 0);
  const bikes = vs.filter((v) => v.kind === "motorcycle");
  const bike = bikes.find((b) => String(b.id) === String(bikeLegs[0]?.vehicle_id)) ?? null;
  const titles = tripTitles(trip.name, trip.direction, legs);

  const undated = isUndated(start);
  const fullKm = limitOf({ vehicle_id: bike?.id ?? null }).km;
  // Bikes whose shorter reach makes the app choose new towns by itself, with their km a day on this trip.
  const shorter = Object.fromEntries(bikes.map((b) => [String(b.id), limitOf({ vehicle_id: b.id, trip_id: trip.id, mode: "motorcycle" }).km] as const).filter(([, km]) => mustReplan(trip, km, today())));
  const seasonal = weather.some((w) => w.source === "seasonal");
  const lows = weather.filter((w) => w.tmin != null).map((w) => w.tmin!), highs = weather.filter((w) => w.tmax != null).map((w) => w.tmax!);
  const range = lows.length && highs.length ? u.temps(Math.min(...lows), Math.max(...highs)) : "";

  const own = {
    tripId: trip.id,
    name: trip.name ?? "",
    start, end,
    dates: `${fmtRangeDays(start, end, trip.suggest_stops)}${undated && trip.month ? `, maybe in ${MONTHS[trip.month - 1]}` : ""}`,
    bike,
    bikes: bikeLegs.length ? bikes.filter((b) => b.active || String(b.id) === String(bike?.id)) : null,
    dayKm: limitOf({ vehicle_id: bike?.id ?? null, trip_id: trip.id, mode: "motorcycle" }).km,
    support: trip.mode === "motorcycle" || trip.mode === "moto_support" ? trip.mode === "moto_support" : null,
    stays: stays.map((s) => ({ id: s.id, place: short(s.place.name), nights: days(daysBetween(s.check_in, s.check_out), "night"), accommodation: s.accommodation })),
    activities: trip.activities,
    month: trip.month ?? null,
    group: !!trip.is_group,
    levels: trip.is_group && gravel ? { own: (await riderLevel()).level, group: trip.group_level ?? null } : null,
    camping: camps(trip, stays) || (trip.camping ?? null),
    fixed: stays.filter((s) => s.fixed).map((s) => short(s.place.name)),
    roads: bikeLegs.some(canChoose) ? { value: roadLike(trip), replans: movesTowns(t, today()), other: bikeLegs.filter((l) => l.road_pref).length } : null,
    pace: bikeLegs.length ? { value: trip.pace ?? "longer", own: trip.own_km ?? null, leisurely: paceKm(fullKm, "leisurely"), longer: fullKm, replansBelow: movesTowns(t, today()) ? trip.towns_km! : 0, asks: end >= today() && savesDays(t, fullKm, today(), limitOf) } : null,
    shorter,
    stops: (() => {
      const list = trip.suggest_stops ? [] : stopsOf(legs, today()), nights = list.reduce((a, s) => a + s.nights, 0);
      return list.length ? `${days(list.length, "stop")}${nights ? `, ${days(nights, "night")}` : ""}` : null;
    })(),
  };
  const newTowns = newTownsStep(t, limitOf, today(), u);

  return (
    <TripDetails {...own} edit={edit} title={titles.title}>
      <ScreenHead back="/" title={titles.title} sub={<TripSub route={titles.route} start={start} end={end} choosing={trip.suggest_stops} />} />
      <Screen className="space-y-5">
        {/* A question comes before the lists, so that nobody misses it (Jesse, Dec 29). */}
        {newTowns && <section className="rounded-[18px] bg-sand p-[18px]"><NewTowns tripId={trip.id} title={newTowns.title} sub={newTowns.sub} after={newTowns.after} pin={newTowns.pin} /></section>}
        <TripTotals t={t} limitOf={limitOf} />

        <DetailRows {...own} />

        <section className="border-b border-line">
          <details className="group">
            <summary className="row cursor-pointer list-none">
              <RowBody title="Weather" right={chevron} sub={undated ? "Appears once you set dates" : `${range ? `${range}, ` : ""}${seasonal ? `typical for these dates. The forecast comes ${FORECAST_DAYS} days ahead` : weather.length ? "from the forecast" : "not known yet"}`} />
            </summary>
            <div className="space-y-3 pb-5">
              {weatherError && <p className="text-alert">{weatherError}</p>}
              {undated && <p className="muted">Give the trip its dates first, under Dates above.</p>}
              {!undated && weather.length === 0 && !weatherError && <p className="muted">No weather yet. Past days are not looked up.</p>}
              <ul>
                {weather.map((w) => (
                  <li key={`${w.day}-${w.place}`} className="flex items-center gap-3 py-2 text-[15px] leading-snug">
                    <span className="w-8 text-xl">{weatherEmoji(w)}</span>
                    <span className="min-w-0 flex-1"><span className="block font-semibold">{tripDay(start, w.day).replace(" · ", ", ")}</span><span className="block truncate text-muted">{short(w.place)}{w.source === "seasonal" ? ", typical" : ""}</span></span>
                    <span className="text-right"><span className="block font-semibold">{w.tmin == null ? "–°" : u.t(w.tmin)} / {w.tmax == null ? "–°" : u.t(w.tmax)}</span>
                      <span className="block text-muted">{w.source === "forecast" ? u.rain(w.precip_mm ?? 0) : `rain ${w.rain_chance ?? "–"}%`}{w.wind_ms != null && w.wind_ms >= 8 ? `, wind ${u.wind(w.wind_ms)}` : ""}</span></span>
                  </li>
                ))}
              </ul>
              {!undated && <ActionButton action={refreshWeather.bind(null, trip.id)} pendingText="Refreshing…">Refresh the weather</ActionButton>}
              {!undated && <p className="muted">{seasonal ? `Days more than ${FORECAST_DAYS} days away show typical weather, the average of the last 5 years. They change to the YR forecast by themselves when you open the trip closer to the date.` : "Forecast from YR (MET Norway)."} Weather data: MET Norway (CC BY 4.0), Open-Meteo.</p>}
            </div>
          </details>
          <details className="group">
            <summary className="row cursor-pointer list-none"><RowBody title="How clothing is worked out" sub={undated ? "Appears once you set dates, because it follows the weather" : clothing.unknownWeather ? "Weather not known yet, so only the basic rules apply" : "From the weather and your own rules"} right={chevron} /></summary>
            <div className="space-y-2 pb-5">
              <ul className="space-y-1.5 text-[15px] leading-snug">
                {clothing.lines.map((l) => <li key={l.id} className="flex justify-between gap-3"><span><b>{l.qty}</b> {l.name}</span><span className="text-right text-muted">{l.why}</span></li>)}
              </ul>
              <Link href={`/trips/${trip.id}/pack`} className="lnk">Change it on the packing list</Link>
            </div>
          </details>
          <SavePdf tripId={trip.id} />
          {today() >= start && <RowLink href={`/trips/${trip.id}/review`} title="Review this trip" sub={trip.status === "reviewed" ? "Done. You can still change it" : "What you didn't use, what you forgot, and notes"} />}
        </section>

        {versions.length > 1 && (
          <section>
            <h2 className="h2 mb-2">Versions of this trip</h2>
            {versions.map((v, i) => {
              const now = i + 1 === vNo;
              const body = <RowBody title={`Version ${i + 1}${i + 1 === versions.length ? ", the newest" : ""}`} sub={fmtRange(v.start_date, v.end_date)} right={now ? <span className="font-semibold text-muted">You are here</span> : undefined} />;
              return now ? <div key={v.id} className="row">{body}</div> : <Link key={v.id} href={`/trips/${v.id}`} className="row">{body}</Link>;
            })}
          </section>
        )}

        <div className="flex flex-col items-start gap-1">
          {resetPlan && (
            <ActionButton action={resetTrip.bind(null, trip.id)} confirmTitle="Start this trip over?" className="lnk" pendingText="Starting over…"
              confirmSub={`A new version: ${resetPlan.route}, ${days(resetPlan.days)}${undated ? "" : ` from ${fmtDay(start)}`}. Build it up from there by adding days or stops.`}
              confirmText="Reset the planning?" confirmNote="This version is kept: you can go back to it under Trip Settings.">
              Reset: start the planning over
            </ActionButton>
          )}
          {versions.length > 1 ? (
            <ActionButton action={deleteTripVersion.bind(null, trip.id)} confirmTitle={`${titles.title} (version ${vNo})`} confirmSub={fmtRange(start, end)} confirmText="Delete this version?" className="lnk !text-alert"
              confirmNote={`The other ${versions.length === 2 ? "version stays" : `${versions.length - 1} versions stay`}. This can't be undone.`}>Delete this version</ActionButton>
          ) : (
            <ActionButton action={deleteTrip.bind(null, trip.id)} confirmTitle={titles.title} confirmSub={fmtRange(start, end)} confirmText="Delete this trip?" confirmNote="This can't be undone." className="lnk !text-alert">Delete this trip</ActionButton>
          )}
        </div>
      </Screen>
    </TripDetails>
  );
}
