import Link from "next/link";
import { notFound } from "next/navigation";
import ActionButton from "@/components/ActionButton";
import { deleteTrip, refreshWeather } from "@/app/actions";
import { tripWithWeather } from "@/lib/tripview";
import { daysAway } from "@/lib/trips";
import { daysBetween, fmtRange, iso, today, tripDay } from "@/lib/dates";
import { weatherEmoji, FORECAST_DAYS } from "@/lib/weather";
import { DIRECTION_LABEL, MODE_LABEL } from "@/lib/types";
import { mapsLink } from "@/lib/geo";

export default async function Overview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await tripWithWeather(+id);
  if (!t) notFound();
  const { trip, legs, stays, weather, weatherError, clothing } = t;
  const short = (n: string) => n.split(",")[0];
  const untilStart = daysBetween(today(), trip.start_date);
  const seasonal = weather.some((w) => w.source === "seasonal");

  return (
    <>
      <section className="card space-y-1">
        <p className="text-lg font-semibold">{fmtRange(trip.start_date, trip.end_date)}</p>
        <p className="muted">
          {trip.kind} · {DIRECTION_LABEL[trip.direction]} · {MODE_LABEL[trip.mode]} · {daysAway(trip)} day{daysAway(trip) > 1 ? "s" : ""}
        </p>
        {untilStart > 0 && <p className="text-sm text-sea">Leaving in {untilStart} day{untilStart > 1 ? "s" : ""}</p>}
        {trip.activities.length > 0 && <p className="text-sm">Activities: {trip.activities.join(", ")}</p>}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Itinerary</h2>
        <ol className="space-y-3 text-sm">
          {legs.map((l) => (
            <li key={l.id}>
              <p><span className="font-medium">{tripDay(iso(trip.start_date), l.day)}</span> · {MODE_LABEL[l.mode]}</p>
              <p>
                <a className="underline" href={mapsLink(l.from_place)}>{short(l.from_place.name)}</a> →{" "}
                <a className="underline" href={mapsLink(l.to_place)}>{short(l.to_place.name)}</a>
                {l.via.length > 0 && <span className="muted"> via {l.via.map((v) => short(v.name)).join(", ")}</span>}
                {l.fuel && <span className="muted"> · {l.fuel.route_km} km</span>}
              </p>
              {stays.filter((s) => s.check_in === l.day && s.place.name === l.to_place.name).map((s) => (
                <p key={s.id} className="muted pl-3">🛏️ {daysBetween(s.check_in, s.check_out)} night(s){s.accommodation ? ` · ${s.accommodation}` : ""}</p>
              ))}
            </li>
          ))}
        </ol>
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
        <ActionButton action={deleteTrip.bind(null, trip.id)} confirmText="Delete this trip and its lists?" className="text-sm text-alert underline">
          Delete trip
        </ActionButton>
      </div>
    </>
  );
}
