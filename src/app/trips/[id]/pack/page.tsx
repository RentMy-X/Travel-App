import { notFound } from "next/navigation";
import PackList from "@/components/PackList";
import { sql } from "@/lib/db";
import { tripWithWeather } from "@/lib/tripview";
import { isAdmin } from "@/lib/admin";
import { daysAway, hasSupport, laundryDays, rarelyUsed, syncList, tripItems, tripModes } from "@/lib/trips";
import { eachDay, fmtRange, isUndated, iso, today } from "@/lib/dates";
import { tripTitles } from "@/lib/title";
import SavePdf from "@/components/SavePdf";
import { RowBody, Screen, ScreenHead } from "@/components/Screen";
import Icon from "@/components/Icon";
import { me } from "@/lib/riders";
import type { Leg } from "@/lib/types";
import { units } from "@/lib/myUnits";

export default async function Pack({ params }: { params: Promise<{ id: string }> }) {
  const u = await units();
  const { id } = await params;
  const t = await tripWithWeather(+id);
  if (!t) notFound();
  await syncList(t.trip, t.legs, t.stays);
  const items = await tripItems(+id);
  const laundry = await laundryDays(), admin = await isAdmin();
  const defaults = admin ? await sql<{ id: number; name: string }[]>`select id, lower(name) as name from travel.default_items` : [];
  const modes = tripModes(t.trip, t.legs);
  const notes = await sql<{ id: number; name: string; direction: string; start_date: string; end_date: string; review_notes: string }[]>`
    select t.id, t.name, t.direction, t.start_date, t.end_date, t.review_notes from travel.trips t
    where t.rider_id = ${await me()} and t.id <> ${+id} and t.review_notes is not null
      and (t.kind = ${t.trip.kind} or t.mode = any(${[...modes, t.trip.mode]}::text[]))
    order by t.start_date desc limit 5`;
  const noteLegs = notes.length ? await sql<Pick<Leg, "trip_id" | "from_place" | "to_place">[]>`select trip_id, from_place, to_place from travel.legs where trip_id in ${sql(notes.map((n) => n.id))} order by trip_id, seq` : [];

  const lows = t.weather.filter((w) => w.tmin != null).map((w) => w.tmin!), highs = t.weather.filter((w) => w.tmax != null).map((w) => w.tmax!);
  // Warm and rain clothes only come along when the weather asks for them, so say it when a day's weather is missing.
  const noWeather = t.trip.status !== "reviewed" && !isUndated(t.trip.start_date) && eachDay(t.trip.start_date, t.trip.end_date).some((d) => d >= today() && !t.weather.some((w) => w.day === d && w.tmin != null));
  return (
    <>
      <ScreenHead back={`/trips/${id}`} title="Packing list" sub={tripTitles(t.trip.name, t.trip.direction, t.legs).title} />
      <Screen>
        <p className="text-[15px] leading-snug text-muted">This list is a starting point. You are responsible for what you pack. Riding gear is not on it: all the gear, all the time (ATGATT) is up to each rider.</p>
        {noWeather && <p role="status" className="rounded-[14px] bg-sun-light px-3.5 py-3 leading-snug"><b>The weather could not be loaded for every day.</b> Warm and rain clothes may be missing from this list. The app tries again each time you open it.</p>}
        {notes.length > 0 && (
          <details className="group rounded-[14px] bg-sun-light px-3.5">
            <summary className="row cursor-pointer list-none !border-0 active:!bg-transparent">
              <RowBody title="Notes from similar trips" sub={`${notes.length} trip${notes.length === 1 ? "" : "s"}`} right={<Icon name="next" size={18} className="transition group-open:rotate-90" />} />
            </summary>
            <ul className="space-y-3 pb-3.5">
              {notes.map((n) => (
                <li key={n.id}>
                  <span className="font-semibold">{tripTitles(n.name, n.direction, noteLegs.filter((l) => String(l.trip_id) === String(n.id))).title}</span> <span className="muted">{fmtRange(iso(n.start_date), iso(n.end_date))}</span>
                  <p className="whitespace-pre-line">{n.review_notes}</p>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div><SavePdf tripId={+id} kind="packing" /></div>
        <PackList
          tripId={+id}
          group={!!t.trip.is_group}
          undated={isUndated(t.trip.start_date)}
          support={hasSupport(t.trip, t.legs)}
          items={items.map((i) => ({
            ...i, hint: rarelyUsed(i),
            appQty: i.source === "clothing" && i.qty_manual && t.trip.status !== "reviewed" ? t.clothing.amounts.get(String(i.rule_id)) ?? null : null,
            ...(admin && i.source !== "clothing" ? { onDefault: defaults.some((d) => String(d.id) === String(i.default_id) || d.name === i.name.toLowerCase()) } : {}),
          }))}
          washing={!isUndated(t.trip.start_date) && daysAway(t.trip) > laundry ? laundry : undefined}
          clothing={lows.length && highs.length ? u.temps(Math.min(...lows), Math.max(...highs)) : undefined}
        />
      </Screen>
    </>
  );
}
