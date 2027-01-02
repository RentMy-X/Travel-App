import Link from "next/link";
import { redirect } from "next/navigation";
import { RouteFileButton } from "@/components/SaveRoute";
import FindBends from "@/components/FindBends";
import { SURFACE_CREDIT } from "@/lib/gravel";
import { loadFixes, roadAgain } from "@/lib/roadsDb";
import AutoPlan from "@/components/AutoPlan";
import DayMap from "@/components/DayMap";
import DayNotes from "@/components/DayNotes";
import { dayNotes, type NotesOf } from "@/components/dayNotesList";
import DayProblem from "@/components/DayProblem";
import DayStops from "@/components/DayStops";
import HeadWind from "@/components/HeadWind";
import { NavigateDay } from "@/components/Navigate";
import NotesLink, { NotesHeading } from "@/components/NotesLink";
import ReportLink from "@/components/ReportLink";
import { Screen, ScreenHead } from "@/components/Screen";
import { dayTime } from "@/lib/dayTime";
import { crossings } from "@/lib/borders";
import { fmtDay, today } from "@/lib/dates";
import { hoursText } from "@/lib/limits";
import { dayPoints, googleParts } from "@/lib/nav";
import { appNight } from "@/lib/newTowns";
import { balanceFor, isShort, dayContext, dayNo, dayProblem, hasRouteFile, keptShort, roadChoice, short, whyNight } from "@/lib/tripSteps";
import { dayLimits, listsShown, loadTrip } from "@/lib/trips";
import { routeOpened } from "@/lib/beta";
import { DayTips } from "@/components/TipRows";
import { blockedOn, fuelSig, needsPlan, tipsOnDay, tipTitle } from "@/lib/tips";
import { loadTips } from "@/lib/tipsDb";
import { windDue } from "@/lib/wind";
import { units } from "@/lib/myUnits";

/** One riding day: map, the one thing to decide, the stops, and the ways to change it. */
export default async function Day({ params }: { params: Promise<{ id: string; leg: string }> }) {
  const u = await units();
  const { id, leg: legId } = await params;
  const t = await loadTrip(+id);
  const c = t && dayContext(t, legId);
  if (!t || !c) redirect(`/trips/${id}`); // the day was merged or dropped by a change
  const { leg, start } = c;
  if (hasRouteFile(leg)) await routeOpened(leg.day);
  const limitOf = await dayLimits();
  const lim = limitOf(leg);
  const tips = await loadTips();
  const show = await listsShown(), fixes = await loadFixes();
  const here = tipsOnDay(tips, leg);
  const problem = dayProblem(t, leg, limitOf);
  // Quiet, no question (Jesse, Dec 27). While something else is still open, the day may change anyway.
  const shortDay = keptShort(t.legs, leg.id) ? (isShort(leg, lim) || balanceFor(t, leg.id, limitOf) ? "accepted" : undefined)
    : isShort(leg, lim) && !problem && leg.day >= today() ? "open" : undefined;
  const base = `/trips/${id}/day/${leg.id}`;
  const f = leg.fuel;
  const notesOf: NotesOf = { leg, limit: lim, base, night: whyNight(t, leg, limitOf, u), shortDay, whole: leg.break_min && leg.day >= today() ? dayTime(t.legs, leg, limitOf) : undefined };
  const kinds = [dayNotes(notesOf, u).length && "notes", here.length && "tips"].filter(Boolean).join(" and ");
  const about = kinds && `${kinds[0].toUpperCase()}${kinds.slice(1)} about this day`;
  const points = dayPoints(leg);
  const choice = roadChoice(problem, f);
  // The day's main button (Jesse, Dec 28), unless there is something to decide first: then that has it.
  const main = !problem, file = f && hasRouteFile(leg) && <RouteFileButton href={`${base}/beeline?save=1`} main={main} />;
  const oneLink = googleParts(points).length === 1;
  return (
    <>
      <ScreenHead back={`/trips/${id}`} title={[dayNo(start, leg.day), fmtDay(leg.day, { weekday: "short", day: "numeric", month: "long" }).replace(",", "")].filter(Boolean).join(", ")}
        sub={`${short(leg.from_place.name)} to ${short(leg.to_place.name)}${f ? `, ${u.d(f.route_km)}${lim.hours ? `, about ${hoursText(lim.hours.total)} of riding` : ""}` : ""}${leg.via.filter((v) => v.side !== "past").map((v) => `, ${v.visit ? "visiting" : "through"} ${short(v.name)}`).join("")}`} />
      {/* What there is to decide comes before the map, so that all its answers are in view (Jesse, Dec 29). */}
      {problem && <div className="mx-auto max-w-xl px-5 pt-0.5 pb-3"><DayProblem key={problem} problem={problem} leg={leg} limit={lim} base={base} balance={balanceFor(t, leg.id, limitOf)} canMove={!!appNight(t, leg)} /></div>}
      {f && <div className="mx-auto max-w-xl"><DayMap full={`${base}/map`} legId={leg.id} line={f.line} stops={f.stops} close={f.dest_near} choice={choice} tips={here.map((x) => ({ lat: x.lat, lon: x.lon, label: tipTitle(x), scenic: x.type === "scenic" }))} /></div>}
      <Screen className={`space-y-4 ${about ? "!pt-2" : "!pt-4"} !pb-32`}>
        {about && <NotesLink text={about} />}
        {main && file}
        {leg.vehicle_id && (leg.day >= today() || !f) && needsPlan(leg, tips) && <AutoPlan days={[{ id: leg.id, failed: !!leg.fuel_error, label: "this day", sig: `${leg.id}:${leg.via.map((v) => v.name).join("/")}:${leg.vehicle_id}${f ? `:${fuelSig(tips)}` : ""}` }]} />}
        {f && windDue(leg.day, today()) && <HeadWind legId={leg.id} sig={`${leg.day}:${f.route_km}`} />}
        {roadAgain(f, fixes) && <FindBends legIds={[leg.id]} />}
        {f && <DayStops u={u} show={show} borders={crossings(f)} leg={leg} stay={c.stay} base={base} start={start} blocked={blockedOn(tips, leg.day)} />}
        {!main && file}
        {f && !oneLink && <NavigateDay points={points} timing={!!lim.hours} />}
        {about && <NotesHeading text={about} />}
        <DayNotes {...notesOf} />
        <DayTips tips={here} bare />
        {f && (
          <p className="muted">
            Refuel about every {f.closer_km ? `${u.d(f.closer_km)} here, as Refueling Points can be closed or dry,` : u.d(f.refuel_km)} and never ride more than {u.d(f.max_km)} on a tank ({f.vehicle}). Refueling Points can be missing in remote areas, so check before you rely on one. {lim.hours && "The riding time is the time on the bike only: rests, fuel stops and borders come on top. "}Route and map: OSRM, © OpenStreetMap contributors.{f.surface && ` Road surfaces: © OpenStreetMap contributors, ${SURFACE_CREDIT}.`}
          </p>
        )}
        <ReportLink />
      </Screen>
      <div className="fixed inset-x-0 bottom-[calc(var(--trip-bar-h)+env(safe-area-inset-bottom))] z-[1000] border-t border-line bg-white">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-4 px-5 pt-1.5 pb-4">
          <Link href={`${base}/change`} className="lnk shrink-0">Change this day</Link>
          {f && oneLink && <NavigateDay points={points} timing={!!lim.hours} />}
        </div>
      </div>
    </>
  );
}
