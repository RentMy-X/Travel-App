import Link from "next/link";
import { notFound } from "next/navigation";
import ActionButton from "@/components/ActionButton";
import { deleteTrip, refreshWeather, resetTrip, deleteTripVersion } from "@/app/actions";
import { sql } from "@/lib/db";
import { tripWithWeather } from "@/lib/tripview";
import { dayLimits, daysAway } from "@/lib/trips";
import { limitState } from "@/lib/limits";
import { daysBetween, fmtDay, fmtRange, iso, restDays, today, tripDay } from "@/lib/dates";
import { windDue } from "@/lib/wind";
import HeadWind from "@/components/HeadWind";
import { Fragment } from "react";
import RestDay from "@/components/RestDay";
import AddDays from "@/components/AddDays";
import TripBike from "@/components/TripBike";
import AutoPlan from "@/components/AutoPlan";
import MoveTrip from "@/components/MoveTrip";
import { tripTitles } from "@/lib/title";
import { distanceParts } from "@/lib/distance";
import DistanceLine from "@/components/DistanceLine";
import RenameTrip from "@/components/RenameTrip";
import BikeIcon, { VanIcon } from "@/components/BikeIcon";
import { options, vehicles } from "@/lib/trips";
import { weatherEmoji, FORECAST_DAYS } from "@/lib/weather";
import { DIRECTION_LABEL, MODE_LABEL } from "@/lib/types";
import { haversineKm, mapsLink } from "@/lib/geo";

export default async function Overview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await tripWithWeather(+id);
  if (!t) notFound();
  const { trip, legs, stays, weather, weatherError, clothing } = t;
  const short = (n: string) => n.split(",")[0];
  const untilStart = daysBetween(today(), trip.start_date);
  const limitOf = await dayLimits();
  const lim = (l: { vehicle_id: number | null }) => limitOf(l).km;
  const accs = await options("accommodation");
  // Versions (Reset): every version of this trip, oldest first.
  const versions = await sql<{ id: number; version: number; start_date: string; end_date: string }[]>`
    select id, version, start_date::text as start_date, end_date::text as end_date from travel.trips
    where coalesce(family_id, id) = (select coalesce(family_id, id) from travel.trips where id = ${trip.id}) order by version`;
  const vNo = versions.findIndex((v) => String(v.id) === String(trip.id)) + 1;
  // What Reset would keep: start, end and the furthest point from the start.
  const resetPlan = (() => {
    if (!legs.length) return null;
    const s0 = legs[0].from_place, e0 = legs[legs.length - 1].to_place;
    const d = (p: { lat: number; lon: number }) => haversineKm([s0.lat, s0.lon], [p.lat, p.lon]);
    const far = legs.map((l) => l.to_place).reduce((a, b) => (d(b) > d(a) ? b : a), e0);
    const two = d(e0) < 3 && d(far) >= 3;
    return { route: (two ? [s0, far, e0] : [s0, e0]).map((p) => short(p.name)).join(" → "), days: two ? 2 : 1 };
  })();
  const bikeLegs = legs.filter((l) => l.mode === "motorcycle" || l.mode === "moto_support");
  const bikes = (await vehicles()).filter((v) => v.kind === "motorcycle");
  const tripBike = bikes.find((b) => b.id === bikeLegs[0]?.vehicle_id) ?? null;
  const restStops = (j: number, d: string) => legs.slice(j).map((l) => ({
    place: l.to_place, label: tripDay(iso(trip.start_date), l.day).split(" · ")[0], freed: daysBetween(d, l.day),
    hasStay: stays.some((s) => s.check_in === l.day && s.place.name === l.to_place.name),
  }));

  const titles = tripTitles(trip.name, trip.direction, legs);
  const support = trip.mode === "moto_support" || legs.some((l) => l.mode === "moto_support" || l.support_vehicle_id != null);

  const seasonal = weather.some((w) => w.source === "seasonal");

  return (
    <>
        {(() => {
          const road = legs.filter((l) => l.mode !== "air");
          const n = {
            long: road.filter((l) => ["over", "far"].includes(limitState(l, lim(l)))).length,
            short: road.filter((l) => l.fuel && l.fuel.route_km < lim(l) / 2).length,
            unplanned: road.filter((l) => !l.fuel).length,
          };
          const parts = [n.long && `${n.long} long day${n.long > 1 ? "s" : ""}`, n.short && `${n.short} short day${n.short > 1 ? "s" : ""}`, n.unplanned && `${n.unplanned} day${n.unplanned > 1 ? "s need" : " needs"} attention`].filter(Boolean);
          return parts.length > 0 && (
            <section className={`card text-sm ${n.long ? "border-2 border-alert" : "border-2 border-sun"}`}>
              <span className={n.long ? "font-bold text-alert" : ""}>{parts.join(" · ")}</span> ({(() => { const b = road.map((l) => limitOf({ vehicle_id: l.vehicle_id })).find((x) => x.bike); return b ? `${b.bike!.name}: ${b.km} km/day` : `limit ${limitOf({ vehicle_id: null }).km} km/day`; })()}).{" "}
              <Link href={`/trips/${trip.id}/fuel`} className="text-sea underline">Open Route planning</Link>
            </section>
          );
        })()}
      <section className="card flex gap-3">
        {tripBike ? (
          <span className="flex w-11 shrink-0 flex-col items-center pt-1" title={MODE_LABEL[trip.mode]}>
            <BikeIcon kind={tripBike.icon} color={tripBike.icon_color} className="h-7 w-11" />
            {support && <VanIcon className="mt-1 h-7 w-11" />}
          </span>
        ) : null}
        <div className="min-w-0 flex-1 space-y-1">
          <RenameTrip tripId={trip.id} name={trip.name ?? ""} />
          {versions.length > 1 && (
            <p className="text-sm">
              <span className="font-medium">Version {vNo} of {versions.length}{vNo === versions.length ? " (newest)" : ""}</span>
              {versions.filter((v) => String(v.id) !== String(trip.id)).map((v) => (
                <span key={v.id}> · <Link href={`/trips/${v.id}`} className="text-sea underline">Version {versions.indexOf(v) + 1}</Link></span>
              ))}
            </p>
          )}
          {titles.route && <p className="font-medium">{titles.route}</p>}
          {support && <p className="text-sm text-ink/80">With support vehicle</p>}
          <MoveTrip tripId={trip.id} start={iso(trip.start_date)} end={iso(trip.end_date)} />
          <DistanceLine parts={distanceParts(legs.map((l) => ({ day: l.day, mode: l.mode, km: l.fuel?.route_km })), stays, iso(trip.start_date), iso(trip.end_date))} className="block text-sm" />
          <p className="muted">
            {DIRECTION_LABEL[trip.direction]} · {daysAway(trip)} day{daysAway(trip) > 1 ? "s" : ""} in total.
          </p>
          {untilStart > 0 && <p className="text-sm text-sea">Leaving in {untilStart} day{untilStart > 1 ? "s" : ""}</p>}
          {trip.activities.length > 0 && <p className="text-sm">Activities: {trip.activities.join(", ")}</p>}
          <a href={`/trips/${trip.id}/pdf`} className="btn-ghost btn-small mt-2 inline-block">Download trip summary (PDF)</a>
        </div>
      </section>

      <AutoPlan days={legs.filter((l) => l.mode !== "air" && !l.fuel && l.vehicle_id).map((l) => ({ id: l.id, failed: !!l.fuel_error, label: tripDay(iso(trip.start_date), l.day).split(" · ")[0], sig: `${l.id}:${l.from_place.name}:${l.to_place.name}:${l.via.map((v) => v.name).join("/")}:${l.vehicle_id}` }))} />
      {bikeLegs.length > 0 && (
        <TripBike tripId={trip.id} bike={tripBike} bikes={bikes.filter((b) => b.active || b.id === tripBike?.id)} dayKm={limitOf({ vehicle_id: tripBike?.id ?? null }).km} />
      )}

      <section className="card space-y-3">
        <h2 className="h2">Itinerary</h2>
        <ol className="space-y-3 text-sm">
          {legs.map((l, i) => (
            <Fragment key={l.id}>
            <li>
              <p className="flex flex-wrap items-center gap-x-2">
                <span><span className="font-medium">{tripDay(iso(trip.start_date), l.day)}{l.fuel ? ` · ${l.fuel.route_km} km` : ""}</span> · {MODE_LABEL[l.mode]}</span>
                {l.mode !== "air" && (() => {
                  const st = limitState(l, lim(l));
                  const tag = !l.fuel ? ["Attention needed", "bg-line text-muted"]
                    : st === "over" || st === "far" ? [`Long day · ${l.fuel.route_km - lim(l)} km over`, "bg-alert text-white"]
                    : st === "accepted" ? ["Long day · accepted", "bg-sand text-ink"]
                    : l.fuel.route_km < lim(l) / 2 ? ["Short day", "bg-sun-light text-sun"] : null;
                  return tag && <Link href={`/trips/${trip.id}/fuel#leg-${l.id}`} className={`rounded-full px-2 py-0.5 text-xs font-medium ${tag[1]}`}>{tag[0]}</Link>;
                })()}
                {l.mode !== "air" && limitOf(l).border && (
                  <span className="rounded-full bg-sand px-2 py-0.5 text-xs font-medium text-ink">🛂 Border day · limit {lim(l)} km</span>
                )}
                {l.mode !== "air" && l.fuel?.ferry && (() => { const fe = l.fuel!.ferry!; const t = limitOf(l).ferry?.time;
                  const txt = !fe.decided ? "Ferry or road?" : fe.chosen === "ferry" && (!t || t === "unknown") ? "Check the ferry times" : fe.chosen === "ferry" ? "Ferry day" : null;
                  return txt && <Link href={`/trips/${trip.id}/fuel#leg-${l.id}`} className="rounded-full bg-sun-light px-2 py-0.5 text-xs font-medium text-sun">⛴️ {txt}</Link>; })()}
                {l.mode !== "air" && l.fuel?.route_alt && !l.fuel.route_alt.decided && (
                  <Link href={`/trips/${trip.id}/fuel#leg-${l.id}`} className="rounded-full bg-sun-light px-2 py-0.5 text-xs font-medium text-sun">🧭 Choose a route</Link>
                )}
                {l.mode !== "air" && (() => { const tw = limitOf(l).twisty; return tw && (
                  <Link href={`/trips/${trip.id}/fuel#leg-${l.id}`} className={`rounded-full px-2 py-0.5 text-xs font-medium ${tw.choice ? "bg-sand text-ink" : "bg-sun-light text-sun"}`}>
                    ⛰️ Twisty day · {tw.choice === "accept" ? `limit ${tw.suggestKm} km` : tw.choice === "keep" ? `limit kept ${tw.beforeKm} km` : "lower the limit?"}
                  </Link>); })()}
              </p>
              <p>
                <a className="underline" href={mapsLink(l.from_place)}>{short(l.from_place.name)}</a> →{" "}
                <a className="underline" href={mapsLink(l.to_place)}>{short(l.to_place.name)}</a>
                {l.via.length > 0 && <span className="muted"> via {l.via.map((v) => short(v.name)).join(", ")}</span>}
              </p>
              {l.fuel && l.mode !== "air" && windDue(l.day, today()) && <HeadWind legId={l.id} sig={`${l.day}:${l.fuel.route_km}`} />}
              {stays.filter((s) => s.check_in === l.day && s.place.name === l.to_place.name).map((s) => (
                <p key={s.id} className="muted pl-3">🛏️ {daysBetween(s.check_in, s.check_out)} night(s){s.accommodation ? ` · ${s.accommodation}` : ""}</p>
              ))}
            </li>
            {restDays(l.day, legs[i + 1]?.day).map((d) => (
              <li key={d}>
                <p><span className="font-medium">{tripDay(iso(trip.start_date), d)}</span>: {short(l.to_place.name)}</p>
                <p className="muted">No travel: rest day</p>
                <RestDay legId={legs[i + 1].id} day={d} dayLabel={tripDay(iso(trip.start_date), d).split(" · ")[0]} stops={restStops(i + 1, d)} />
              </li>
            ))}
            </Fragment>
          ))}
        </ol>
        {(() => {
          const sd = (d: string) => tripDay(iso(trip.start_date), d).split(" · ")[0];
          const nightsAt = (l: (typeof legs)[number]) => {
            const st = stays.find((x) => x.check_in === l.day && x.place.name === l.to_place.name);
            return st ? daysBetween(st.check_in, st.check_out) : 0;
          };
          return (
            <AddDays tripId={trip.id} start={iso(trip.start_date)} end={iso(trip.end_date)} today={today()} accommodations={accs}
              stops={legs.map((l) => ({ legId: l.id, label: sd(l.day), place: short(l.to_place.name), nights: nightsAt(l) }))}
              departures={legs.map((l) => ({ legId: l.id, label: sd(l.day), place: `${short(l.from_place.name)} → ${short(l.to_place.name)}`, nights: 0 }))}
              endPlace={legs.length ? short(legs[legs.length - 1].to_place.name) : ""}
              home={legs.length && short(legs[0].from_place.name) !== short(legs[legs.length - 1].to_place.name) ? legs[0].from_place : null}
              firstStop={legs.length ? short(legs[0].to_place.name) : ""} />
          );
        })()}
      </section>

      <section className="card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="h2">Weather</h2>
          <ActionButton action={refreshWeather.bind(null, trip.id)} pendingText="Refreshing…">↻ Refresh</ActionButton>
        </div>
        {weatherError && <p className="text-sm text-alert">{weatherError}</p>}
        {weather.length === 0 && !weatherError && <p className="muted">No weather yet. Past days are not looked up.</p>}
        <ul className="divide-y divide-line">
          {weather.map((w) => (
            <li key={w.day} className="flex items-center gap-3 py-2 text-sm">
              <span className="w-8 text-xl">{weatherEmoji(w)}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{tripDay(iso(trip.start_date), w.day)}</span>
                <span className="muted block truncate">{short(w.place)}{w.source === "seasonal" ? " · typical" : ""}</span>
              </span>
              <span className="text-right">
                <span className="block font-medium">{w.tmin ?? "–"}° / {w.tmax ?? "–"}°</span>
                <span className="muted block">
                  {w.source === "forecast" ? `${w.precip_mm ?? 0} mm` : `rain ${w.rain_chance ?? "–"}%`}
                  {w.wind_ms != null && w.wind_ms >= 8 ? ` · wind ${w.wind_ms} m/s` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <p className="muted text-xs">
          {seasonal
            ? `Days more than ${FORECAST_DAYS} days away show typical weather (average of the last 5 years). They switch to the YR forecast automatically when you open the trip closer to the date.`
            : "Forecast from YR (MET Norway)."}
          {" "}Weather data: MET Norway (CC BY 4.0), Open-Meteo.
        </p>
      </section>

      <section className="card space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="h2">Clothing</h2>
          <Link href={`/trips/${trip.id}/pack`} className="text-sm text-sea underline">Packing list</Link>
        </div>
        {clothing.unknownWeather && <p className="muted">Weather not known yet, so only the basic rules apply.</p>}
        <ul className="space-y-1 text-sm">
          {clothing.lines.map((l) => (
            <li key={l.rule.id} className="flex justify-between gap-2">
              <span><b>{l.qty}×</b> {l.rule.name}</span>
              <span className="muted text-right">{l.why}</span>
            </li>
          ))}
        </ul>
        <Link href="/settings/clothing" className="muted text-xs underline">Change the clothing rules</Link>
      </section>

      <div className="pt-2 text-center">
        {resetPlan && (
          <p className="pb-3">
            <ActionButton action={resetTrip.bind(null, trip.id)} confirmTitle="Start this trip over?"
              confirmSub={`A new version: ${resetPlan.route}, ${resetPlan.days === 2 ? "2 days" : "1 day"} from ${fmtDay(iso(trip.start_date))}. Build it up from there with Add days.`}
              confirmText="Reset the planning?" confirmNote="This version is kept: you can switch back to it at the top of the Overview." pendingText="Starting over…" className="btn-ghost w-full">
              ↺ Reset: start the planning over
            </ActionButton>
          </p>
        )}
        {versions.length > 1 ? (
          <ActionButton action={deleteTripVersion.bind(null, trip.id)} confirmTitle={`${tripTitles(trip.name, trip.direction, legs).title} (version ${vNo})`} confirmSub={fmtRange(iso(trip.start_date), iso(trip.end_date))} confirmText="Delete this version?" confirmNote={`The other ${versions.length - 1 === 1 ? "version stays" : `${versions.length - 1} versions stay`}. This can't be undone.`} className="text-sm text-alert underline">
            Delete this version
          </ActionButton>
        ) : (
          <ActionButton action={deleteTrip.bind(null, trip.id)} confirmTitle={tripTitles(trip.name, trip.direction, legs).title} confirmSub={fmtRange(iso(trip.start_date), iso(trip.end_date))} confirmText="Delete this trip?" confirmNote="This can't be undone." className="text-sm text-alert underline">
            Delete trip
          </ActionButton>
        )}
      </div>
    </>
  );
}
