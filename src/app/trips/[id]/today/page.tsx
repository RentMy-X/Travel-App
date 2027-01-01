import { redirect } from "next/navigation";
import FindBends from "@/components/FindBends";
import { loadFixes, roadAgain } from "@/lib/roadsDb";
import AutoPlan from "@/components/AutoPlan";
import DayProblem from "@/components/DayProblem";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import MorningCheck from "@/components/MorningCheck";
import TodayRide from "@/components/TodayRide";
import { crossings } from "@/lib/borders";
import { fmtDay, iso, today } from "@/lib/dates";
import { balanceFor, dayFacts, dayNo, dayProblem, keptShort, restTitle, short } from "@/lib/tripSteps";
import { appNight } from "@/lib/newTowns";
import BetaBox from "@/components/BetaBox";
import { routeOpened } from "@/lib/beta";
import ThanksBox from "@/components/ThanksBox";
import QuestionBox from "@/components/QuestionBox";
import TipsWaiting, { DayTips } from "@/components/TipRows";
import { blockedOn, fuelSig, needsPlan, tipsOnDay } from "@/lib/tips";
import { loadTips } from "@/lib/tipsDb";
import { dayLimits, listsShown, loadTrip, morningItems } from "@/lib/trips";
import { units } from "@/lib/myUnits";

/** Today's ride, for on the road. The app opens here during a trip. */
export default async function Today({ params }: { params: Promise<{ id: string }> }) {
  const u = await units();
  const { id } = await params;
  const t = await loadTrip(+id);
  const now = today();
  if (!t || now < iso(t.trip.start_date) || now > iso(t.trip.end_date)) redirect(`/trips/${id}`);
  const start = iso(t.trip.start_date), trip = `/trips/${id}`;
  // The morning the trip starts: a last look at the important items.
  const morning = await morningItems(t.trip, t.legs, t.stays);
  const rides = t.legs.filter((l) => l.day === now);
  if (rides.some((l) => l.mode === "motorcycle" || l.mode === "moto_support")) await routeOpened(now);
  const limitOf = await dayLimits();
  const tips = await loadTips();
  const show = await listsShown(), fixes = await loadFixes();
  const next = t.legs.find((l) => l.day > now);
  const stayOf = (l: (typeof rides)[number]) => t.stays.find((s) => s.check_in === l.day && s.place.name === l.to_place.name);
  const from = rides[0]?.from_place.name, to = rides[rides.length - 1]?.to_place.name;
  return (
    <>
      <ScreenHead back={trip} title={`Today, ${dayNo(start, now).toLowerCase()}`} sub={rides.length ? `${short(from)} to ${short(to)}${rides.every((l) => l.fuel) ? `, ${u.d(rides.reduce((a, l) => a + l.fuel!.route_km, 0))}` : ""}` : "Rest day"} />
      <Screen className="space-y-4 !pb-24">
        <QuestionBox />
        <TipsWaiting />
        <ThanksBox />
        <BetaBox onlyToday />
        {morning.items.length > 0 && <MorningCheck tripId={+id} {...morning} />}
        {rides.map((l) => {
          if (l.mode === "air") return <p key={l.id} className="text-[17px]">Flight from {short(l.from_place.name)} to {short(l.to_place.name)}.</p>;
          const p = dayProblem(t, l, limitOf);
          return l.fuel ? (
            <div key={l.id} className="space-y-4">
              {roadAgain(l.fuel, fixes) && <FindBends legIds={[l.id]} />}
              <TodayRide show={show} borders={crossings(l.fuel)} leg={l} stay={stayOf(l)} trip={trip} blocked={blockedOn(tips, l.day)} />
              {l.vehicle_id && needsPlan(l, tips) && <AutoPlan days={[{ id: l.id, failed: !!l.fuel_error, label: "today again, around the closed fuel stop", sig: `${l.id}:${l.vehicle_id}:${fuelSig(tips)}` }]} />}
              <DayTips tips={tipsOnDay(tips, l)} />
              <RowLink href={`${trip}/day/${l.id}`} icon="route" title="Map and changes for today" sub={p ? "There is something to decide on this day" : undefined} />
            </div>
          ) : (
            <div key={l.id} className="space-y-4">
              {p && <DayProblem problem={p} leg={l} limit={limitOf(l)} base={`${trip}/day/${l.id}`} balance={balanceFor(t, l.id, limitOf)} canMove={!!appNight(t, l)} />}
              {l.vehicle_id && <AutoPlan days={[{ id: l.id, failed: !!l.fuel_error, label: "today", sig: `${l.id}:${l.vehicle_id}` }]} />}
            </div>
          );
        })}
        {!rides.length && (
          <section className="rounded-[20px] bg-ink p-5 text-white">
            <p className="font-semibold text-[#facc15]">No travelling today</p>
            <h2 className="my-0.5 text-[34px] leading-[1.1] font-bold tracking-tight">{restTitle(t.stays.find((x) => x.check_in <= now && now < x.check_out)?.place.name)}</h2>
          </section>
        )}
        {next && <RowLink href={next.mode === "air" ? trip : `${trip}/day/${next.id}`} icon="cal" title={`Next: ${short(next.to_place.name)}`} sub={`${fmtDay(next.day).replace(",", "")}${next.fuel ? `, ${dayFacts(next, limitOf(next), false, keptShort(t.legs, next.id), u)}` : ""}`} />}
      </Screen>
    </>
  );
}
