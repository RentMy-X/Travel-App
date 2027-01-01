import { redirect } from "next/navigation";
import DayBreaks from "@/components/DayBreaks";
import OwnDay from "@/components/OwnDay";
import { EndElsewhere, LookAgain, PickCar, RestInstead } from "@/components/ChangeDay";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import PickArea from "@/components/PickArea";
import { rideArea } from "@/lib/pickArea";
import ViaEditor from "@/components/ViaEditor";
import { ACCEPT_OVER_KM, homeReach, hoursText, limitState, reachOf } from "@/lib/limits";
import { canChoose, currentRoad, roadLike } from "@/lib/roads";
import { dayContext, dayNo, short } from "@/lib/tripSteps";
import { isUndated, today } from "@/lib/dates";
import { breakText } from "@/lib/breaks";
import { dayTime } from "@/lib/dayTime";
import { dayLimits, loadTrip, vehicles } from "@/lib/trips";
import { viaText } from "@/lib/visits";
import { units } from "@/lib/myUnits";

/** Every way to change one riding day, as a short menu; each opens on its own screen. */
export default async function ChangeDayPage({ params, searchParams }: { params: Promise<{ id: string; leg: string }>; searchParams: Promise<{ do?: string; to?: string }> }) {
  const u = await units();
  const { id, leg: legId } = await params;
  const { do: what, to: goTo } = await searchParams;
  const t = await loadTrip(+id);
  const c = t && dayContext(t, legId);
  if (!t || !c) redirect(`/trips/${id}`);
  const { leg, start } = c;
  const trip = `/trips/${id}`, base = `${trip}/day/${leg.id}`;
  const from = short(leg.from_place.name), to = short(leg.to_place.name);
  const day = dayNo(start, leg.day);
  const limitOf = await dayLimits(), lim = limitOf(leg);
  // Another end means another road, so what comes off for the twisty road of now doesn't count for it.
  const free = limitOf({ ...leg, fuel: leg.fuel && { ...leg.fuel, twisty_km: 0 } }), reach = reachOf(free);
  const state = limitState(leg, lim.km);
  // Too long, but the rider may ride it anyway: a little over the limit, or within the bike's normal limit on a leisurely trip.
  const keep = state === "over" || (state === "far" && !!lim.longKm && leg.fuel!.route_km <= lim.longKm);

  // Home within this day's reach, skipping the nights in between: its own row, so that it is easy to find (Jesse, Dec 26).
  const home = c.later.find((l) => l.home && l.km <= homeReach(free));
  const homeOver = !home || home.km <= reach ? undefined : `${u.gap(home.km, free.longKm ?? free.km)} over your limit`;

  if (what === "end") return (
    <>
      <ScreenHead back={`${base}/change`} title={`Where does ${day.toLowerCase()} end?`} sub={`Currently ${from} to ${to}`} />
      <Screen><PickArea {...rideArea(leg)}><EndElsewhere trip={trip} legId={leg.id} later={c.later} reach={reach} homeOver={homeOver} now={{ place: leg.to_place, day, km: leg.fuel?.route_km ?? null, keep, leisurely: !!lim.leisurely }}
        finalEnd={c.last ? to : undefined} pick={goTo === "home" ? home?.place : undefined} /></PickArea></Screen>
    </>
  );
  if (what === "via") return (
    <>
      <ScreenHead back={`${base}/change`} title="Visit or ride through a town" sub={`${day}, ${from} to ${to}`} />
      <Screen><PickArea {...rideArea(leg)}><ViaEditor legId={leg.id} start={leg.via} base={base} /></PickArea></Screen>
    </>
  );
  const riding = leg.mode === "motorcycle" || leg.mode === "moto_support", owned = !!lim.own && (lim.km === lim.own || !!lim.longer);
  if (what === "max" && riding && leg.day >= today()) {
    const usual = limitOf({ ...leg, own_km: null, over_ok_km: null }, true);
    return (
      <>
        <ScreenHead back={`${base}/change`} title="Your own maximum" sub={`${day}, ${from} to ${to}${leg.fuel ? `, ${u.d(leg.fuel.route_km)}` : ""}`} />
        <Screen><OwnDay tripId={t.trip.id} legId={leg.id} base={base} day={day} to={to} km={leg.fuel?.route_km ?? null} own={leg.own_km ?? null} current={usual.km} most={limitOf({ vehicle_id: leg.vehicle_id }).km} /></Screen>
      </>
    );
  }
  if (what === "breaks" && riding && leg.day >= today()) return (
    <>
      <ScreenHead back={`${base}/change`} title="Time for breaks" sub={`${day}, ${from} to ${to}${leg.fuel ? `, ${u.d(leg.fuel.route_km)}` : ""}`} />
      <Screen><DayBreaks legId={leg.id} base={base} now={leg.break_min ?? 0} time={dayTime(t.legs, leg, limitOf)} /></Screen>
    </>
  );
  if (what === "rest") return (
    <>
      <ScreenHead back={`${base}/change`} title={`Make ${day.toLowerCase()} a rest day`} sub={`Currently ${from} to ${to}`} />
      <Screen><RestInstead trip={trip} legId={leg.id} here={from} destination={to} laterStays={c.laterStays} undated={isUndated(start)} firstDay={c.firstDay} fixed={c.fixed.after} canStart={c.canStart && !c.firstDay} /></Screen>
    </>
  );

  const bikeDay = riding && canChoose(leg);
  const over = leg.fuel ? leg.fuel.route_km - lim.km : 0;
  const cars = leg.mode === "car" ? (await vehicles()).filter((v) => v.active && v.kind === "car") : [];
  return (
    <>
      <ScreenHead back={base} title={`Change ${day.toLowerCase()}`} sub={`${from} to ${to}`} />
      <Screen>
        {leg.mode === "car" && <PickCar legId={leg.id} value={leg.vehicle_id} vehicles={cars} />}
        <section>
          {home && <RowLink href={`${base}/change?do=end&to=home`} icon="route" title={`Ride home to ${short(home.place.name)}`} sub={`${u.d(home.km)}, home ${home.freed > 1 ? `${home.freed} days` : "a day"} earlier${homeOver ? `, ${homeOver}` : ""}`} />}
          <RowLink href={`${base}/change?do=end`} icon="flag" title="End the day somewhere else" sub="Pick a town on your route" />
          <RowLink href={`${base}/sleep`} icon="bed" title="Sleep over on the way" sub="Split it into two days" />
          <RowLink href={`${base}/change?do=via`} icon="route" title="Visit or ride through a town" sub={leg.via.length ? `Currently ${leg.via.map(viaText).join(", ")}` : "With the time you want to spend there"} />
          {riding && leg.day >= today() && <RowLink href={`${base}/change?do=breaks`} icon="clock" title="Time for breaks" sub={leg.break_min ? `Currently ${breakText(leg.break_min)}` : "See if the day still fits the daylight"} />}
          <RowLink href={`${base}/change?do=rest`} icon="sun" title="Make it a rest day" sub={`Stay in ${from}`} />
          {riding && leg.day >= today() && <RowLink href={`${base}/change?do=max`} icon="bend" title="Set your own maximum for this day" sub={leg.own_km ? `Currently ${u.d(leg.own_km)}` : "Ride slowly, with enough time to stop and explore"} />}
          {t.trip.pace === "own" && <RowLink href={`${trip}/details?edit=pace`} icon="bend" title="Change your maximum for the whole trip" sub={`Currently ${u.d(t.trip.own_km!)} a day`} />}
          {!lim.own && (lim.leisurely || lim.longer) && <RowLink href={`${trip}/details?edit=pace`} icon="bend" title="Ride longer days on the whole trip" sub="Currently at a leisurely pace, 60% of the bike's limit" />}
          {bikeDay && <RowLink href={`${base}/roads`} icon="gravel" title="Choose tar or gravel" sub={currentRoad(roadLike(t.trip, leg))} />}
          {owned ? null : lim.hours?.binds ? <RowLink href="/settings/more/hours" icon="gear" title="Allow longer days" sub={`Currently ${hoursText(lim.maxHours)} of riding a day, on every trip`} />
            : <RowLink href={lim.bike ? `/settings/vehicle/${lim.bike.id}` : "/settings/more/day"} icon="gear" title="Allow longer days" sub={lim.bike ? `The ${lim.bike.name} has its own limit, on every trip` : "Your general daily limit, on every trip"} />}
          <LookAgain legId={leg.id} back={base} ready={!!leg.vehicle_id} />
        </section>
        {over > 0 && state !== "ok" && (
          <p className="text-[15px] leading-snug text-muted">
            {owned ? `This day is ${u.d(over)} over your own maximum.${keep ? " You can still ride it in one day: choose that on the day's own screen." : ""}`
              : lim.hours?.binds ? `This day is about ${hoursText(lim.hours.total)} of riding, and your limit is ${hoursText(lim.hours.max)}. ${state === "far" ? "That is too far over to keep it as it is." : "You can keep it as it is on the day's own screen."}`
              : lim.longKm && leg.fuel!.route_km <= lim.longKm ? `This day is ${u.d(over)} over your leisurely pace. You can still ride it in one day: choose that on the day's own screen.`
              : state === "far" ? `This day is ${u.d(over)} over. Only a day that is at most ${u.d(ACCEPT_OVER_KM)} over can be kept as it is.` : `This day is ${u.d(over)} over. Up to ${u.d(ACCEPT_OVER_KM)} over, you can keep it as it is on the day's own screen.`}
          </p>
        )}
      </Screen>
    </>
  );
}
