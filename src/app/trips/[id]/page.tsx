import Link from "next/link";
import { notFound } from "next/navigation";
import FindBends from "@/components/FindBends";
import { loadFixes, roadAgain } from "@/lib/roadsDb";
import AutoPlan from "@/components/AutoPlan";
import DeleteTrip from "@/components/DeleteTrip";
import HeadWind from "@/components/HeadWind";
import Icon from "@/components/Icon";
import MorningCheck from "@/components/MorningCheck";
import NewTowns from "@/components/NewTowns";
import ReportLink from "@/components/ReportLink";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import SuggestStops from "@/components/SuggestStops";
import ScenicRoads from "@/components/ScenicRoads";
import UndoTowns from "@/components/UndoTowns";
import TripStops from "@/components/TripStops";
import TripTotals, { TripSub } from "@/components/TripTotals";
import { sql } from "@/lib/db";
import { daysBetween, fmtDay, fmtRange, isUndated, iso, today } from "@/lib/dates";
import { tripTitles } from "@/lib/title";
import { sleepWord } from "@/lib/sleeping";
import { dayFacts, dayNo, dayPlaces, dayProblem, days, keptShort, nextStep, problemTag, restRuns, restTitle, short } from "@/lib/tripSteps";
import { dayLimits, morningItems } from "@/lib/trips";
import { tripWithWeather } from "@/lib/tripview";
import { fuelSig, needsPlan, tipsOnDay } from "@/lib/tips";
import { loadTips } from "@/lib/tipsDb";
import TipsWaiting from "@/components/TipRows";
import { windDue } from "@/lib/wind";
import { me } from "@/lib/riders";
import { scenicTrip } from "@/lib/scenicRoads";
import { canUndo } from "@/lib/undoTowns";
import { units } from "@/lib/myUnits";

/** The trip's first screen: the one next step if there is one, then the days as a short list. */
export default async function Route({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ was?: string; by?: string }> }) {
  const u = await units();
  const { id } = await params;
  const { was: before, by } = await searchParams;
  const was = Number(before) || 0; // days before the app chose new towns
  const t = await tripWithWeather(+id);
  if (!t) notFound();
  const { trip, legs, stays, weather, weatherError } = t;
  const start = iso(trip.start_date), end = iso(trip.end_date), now = today();
  const limitOf = await dayLimits();
  const morning = await morningItems(trip, legs, stays);
  const titles = tripTitles(trip.name, trip.direction, legs);
  const tips = await loadTips();
  const fixes = await loadFixes();
  const [newest] = await sql<{ id: number; version: number; versions: number }[]>`
    select id, version, count(*) over ()::int as versions from travel.trips where rider_id = ${await me()} and coalesce(family_id, id) = (select coalesce(family_id, id) from travel.trips where id = ${trip.id}) order by version desc limit 1`;
  const step = nextStep(t, limitOf, now, u);
  const scenic = end > now && !trip.suggest_stops ? scenicTrip(legs) : null;
  const undo = end >= now && !step?.newTowns ? await canUndo(trip.id) : null;
  const undoText = undo === "roads" ? "Undo the other roads" : by === "direct" ? "Go back to the scenic roads" : by === "day" ? "Undo the closer town" : "Undo the new towns";
  // Days without a plan, and days whose fuel stops a tip changed (then there may be no next step to show it in).
  const replan = <AutoPlan total={legs.filter((l) => l.mode !== "air").length} days={legs.filter((l) => l.mode !== "air" && l.vehicle_id && (l.day >= now || !l.fuel) && needsPlan(l, tips)).map((l) => ({ id: l.id, failed: !!l.fuel_error, label: dayNo(start, l.day).toLowerCase(), sig: `${l.id}:${l.from_place.name}:${l.to_place.name}:${l.via.map((v) => v.name).join("/")}:${l.vehicle_id}${l.fuel ? `:${fuelSig(tips)}` : ""}` }))} />;
  const rests = new Map(restRuns(t).map((r) => [String(r.after.id), r]));
  const long = daysBetween(start, end) + 1;
  // For the message after the app planned the trip again by itself: the limit it used.
  const ride = legs.find((l) => l.mode !== "air");
  const limit = ride && limitOf({ vehicle_id: ride.vehicle_id, trip_id: trip.id, mode: ride.mode });

  const dateCol = (d: string) => fmtDay(d, { weekday: "short", day: "numeric" }).replace(",", "");
  const temps = (list: string[]) => {
    const w = weather.filter((x) => list.includes(x.day) && x.tmin != null && x.tmax != null);
    return w.length ? u.temps(Math.min(...w.map((x) => x.tmin!)), Math.max(...w.map((x) => x.tmax!)), "\u2060–\u2060") : "";
  };

  return (
    <>
      <ScreenHead back="/" title={titles.title} sub={<TripSub route={titles.route} start={start} end={end} choosing={trip.suggest_stops} />} />
      <Screen>
        {/* Not everyone opens today's ride before leaving, so the reminder is here too, until it is answered (Jesse, Dec 28). */}
        {morning.items.length > 0 && !morning.done && <MorningCheck tripId={trip.id} {...morning} />}
        <TripTotals t={t} limitOf={limitOf} />
        {!trip.suggest_stops && legs.length > 0 && (
          <div className="flex gap-2.5">
            <Link href={`/trips/${id}/map`} className="btn-ghost flex-1 !px-2 whitespace-nowrap"><Icon name="map" />See the map</Link>
            {/* A rider couldn't find where to edit a trip (Dec 30). */}
            <Link href={`/trips/${id}/details`} className="btn-ghost flex-1 !border-2 !border-ink !px-2 !font-bold whitespace-nowrap"><Icon name="edit" />Edit this trip</Link>
          </div>
        )}
        <FindBends legIds={legs.filter((l) => l.mode !== "air" && l.day >= now && !needsPlan(l, tips) && roadAgain(l.fuel, fixes)).map((l) => l.id)} />
        {String(newest.id) !== String(trip.id) && (
          <p className="rounded-[14px] bg-sun-light px-3.5 py-3">You are looking at an older version of this trip. <Link href={`/trips/${newest.id}`} className="font-semibold underline">Open the newest</Link></p>
        )}
        {was > 0 && (
          <div className="rounded-[14px] bg-sun-light px-3.5 py-3"><p>
            {by === "stops" ? "Your stops are changed. " : by === "day" ? "That day now ends in a closer town, for your own maximum. " : by === "direct" ? "Your trip takes the direct road. " : by && limit ? `Your route is planned again${by === "bike" && limit.bike ? ` for the ${limit.bike.name}` : by === "road" ? " for the roads you like" : limit.own ? " for your own maximum" : " for a leisurely pace"}, up to ${u.d(limit.km)} a day. ` : "Your days have new towns. "}
            {long === was ? `The trip still takes ${days(was)}${isUndated(start) ? "" : `, ${fmtRange(start, end)}`}.` : `The trip now takes ${days(long)} instead of ${was}${isUndated(start) ? "" : `: ${fmtRange(start, end)}`}.`}
          </p>{undo && <UndoTowns tripId={trip.id} text={undoText} />}</div>
        )}
        {scenic && <ScenicRoads tripId={trip.id} {...scenic} />}
        <TipsWaiting />
        {step?.newTowns && <section className="rounded-[18px] bg-sand p-[18px]"><NewTowns tripId={trip.id} head={step.head} title={step.title} sub={step.sub} after={step.after} pin={step.pin} back={step.newTowns === "back"} /></section>}
        {step && !step.newTowns && <section className="space-y-3.5 rounded-[18px] bg-sand p-[18px]">
          <div>
            {step.head && <p className="text-sm font-semibold text-sea-dark">{step.head}</p>}
            <h2 className="mt-0.5 mb-1 text-2xl leading-tight font-bold">{step.title}</h2>
            {step.sub && <p className="leading-snug">{step.sub}</p>}
          </div>
          {step.button && <Link href={step.href!} className="btn w-full">{step.button}</Link>}
          {trip.suggest_stops ? <SuggestStops tripId={trip.id} /> : replan}
          {step.after && <p className="text-[15px] leading-snug text-muted">{step.after}</p>}
        </section>}
        {!step && replan}

        {trip.suggest_stops ? <TripStops legs={legs} stays={stays} /> : <section>
          <h2 className="sr-only">Days</h2>
          {legs.map((l) => {
            const p = dayProblem(t, l, limitOf);
            const rest = rests.get(String(l.id));
            const stay = stays.find((s) => s.check_in === l.day && s.place.name === l.to_place.name);
            const places = l.mode === "air" ? "" : dayPlaces(l);
            const n = tipsOnDay(tips, l).length;
            const facts = [dayFacts(l, limitOf(l), p === "long", keptShort(t.legs, l.id), u, false), n ? days(n, "tip") : "", stay?.fixed && !rest ? `fixed night${daysBetween(stay.check_in, stay.check_out) > 1 ? "s" : ""} there` : "", temps([l.day])].filter(Boolean).join(", ").replace(/(\d) (?=[a-z])/g, "$1\u00a0").replace(/fuel stop/g, "fuel\u00a0stop");
            const body = (
              <>
                <span className="w-[64px] shrink-0 text-sm leading-tight whitespace-nowrap text-muted"><b className="block text-base text-ink">{dayNo(start, l.day)}</b>{l.day === now ? <b className="text-sea-dark">Today</b> : dateCol(l.day)}</span>
                <span className="min-w-0 flex-1">
                  {/* Start and end (Jesse, Dec 25). A pair that is too long for one line breaks after the dash, not inside a name. */}
                  <span className="block text-[17px] leading-snug font-semibold"><span className="inline-block">{short(l.from_place.name)} -</span>{" "}<span className="inline-block">{short(l.to_place.name)}</span></span>
                  {places && <span className="block text-[15px] leading-snug text-muted">{places}</span>}
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-snug text-muted">
                    {facts}
                    {p && <span className="tag">{p === "unplanned" && step?.newTowns ? "Planned after your answer" : problemTag(p, l, limitOf(l), u)}</span>}
                    {l.fuel && l.mode !== "air" && windDue(l.day, now) && <HeadWind tag legId={l.id} sig={`${l.day}:${l.fuel.route_km}`} />}
                  </span>
                </span>
              </>
            );
            return (
              <div key={l.id}>
                {l.mode === "air" ? <div className="row">{body}</div> : <Link href={`/trips/${id}/day/${l.id}`} className="row !gap-3">{body}<Icon name="next" size={18} className="text-[#8a8d90]" /></Link>}
                {rest && (
                  <Link href={`/trips/${id}/rest/${rest.next.id}`} className="row !gap-3">
                    <span className="w-[64px] shrink-0 text-sm leading-tight whitespace-nowrap text-muted">
                      <b className="block text-base text-ink">{dayNo(start, rest.days[0])}{rest.days.length > 1 && `–${daysBetween(start, rest.days[rest.days.length - 1]) + 1}`}</b>
                      {isUndated(start) ? "" : rest.days.length === 1 ? dateCol(rest.days[0]) : <>{dateCol(rest.days[0])} –<br />{dateCol(rest.days[rest.days.length - 1])}</>}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] leading-snug font-semibold text-muted">{restTitle(l.to_place.name)}</span>
                      <span className="block text-[15px] text-muted">{days(rest.days.length)}{stay?.fixed ? ", fixed" : ""}{sleepWord(stay) ? `, ${sleepWord(stay)}` : ""}{temps(rest.days) && `, ${temps(rest.days)}`}</span>
                    </span>
                    <Icon name="next" size={18} className="text-[#8a8d90]" />
                  </Link>
                )}
              </div>
            );
          })}
          {isUndated(start) && <RowLink href={`/trips/${id}/details?edit=dates`} icon="cal" title="Set your dates" sub="For the weather and your clothing plan" />}
          <div className="border-t border-line"><Link href={`/trips/${id}/add`} className="lnk">Add days or a stop</Link></div>
          {undo && !was && <UndoTowns tripId={trip.id} text={undoText} />}
          {weatherError && <p className="text-sm text-alert">{weatherError}</p>}
        </section>}
        <div className="flex flex-col items-start">
          <ReportLink />
          <DeleteTrip id={trip.id} name={titles.title} dates={fmtRange(start, end)} versions={newest.versions} inside />
        </div>
      </Screen>
    </>
  );
}
