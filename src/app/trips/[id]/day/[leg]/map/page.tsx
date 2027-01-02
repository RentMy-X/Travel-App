import { redirect } from "next/navigation";
import DayMap from "@/components/DayMap";
import { ScreenHead } from "@/components/Screen";
import { fmtDay } from "@/lib/dates";
import { units } from "@/lib/myUnits";
import { tipsOnDay, tipTitle } from "@/lib/tips";
import { loadTips } from "@/lib/tipsDb";
import { dayContext, dayNo, dayProblem, roadChoice, short } from "@/lib/tripSteps";
import { dayLimits, loadTrip } from "@/lib/trips";

/** The day's map, as large as the phone (a rider, Dec 30: too small to see the small roads). No scrolling, moving a finger moves the map. */
export default async function BigDayMap({ params }: { params: Promise<{ id: string; leg: string }> }) {
  const u = await units();
  const { id, leg: legId } = await params;
  const t = await loadTrip(+id);
  const c = t && dayContext(t, legId);
  if (!t || !c) redirect(`/trips/${id}`);
  const { leg, start } = c, f = leg.fuel, back = `/trips/${id}/day/${leg.id}`;
  if (!f) redirect(back);
  const tips = tipsOnDay(await loadTips(), leg);
  return (
    <div className="fixed inset-x-0 top-[var(--beta-h)] bottom-[calc(var(--trip-bar-h)+env(safe-area-inset-bottom))] flex flex-col bg-paper">
      <ScreenHead back={back} title={[dayNo(start, leg.day), fmtDay(leg.day, { weekday: "short", day: "numeric", month: "long" }).replace(",", "")].filter(Boolean).join(", ")}
        sub={`${short(leg.from_place.name)} to ${short(leg.to_place.name)}, ${u.d(f.route_km)}`} />
      <DayMap legId={leg.id} line={f.line} stops={f.stops} close={f.dest_near} choice={roadChoice(dayProblem(t, leg, await dayLimits()), f)}
        tips={tips.map((x) => ({ lat: x.lat, lon: x.lon, label: tipTitle(x), scenic: x.type === "scenic" }))} />
    </div>
  );
}
