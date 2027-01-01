import Link from "next/link";
import { redirect } from "next/navigation";
import Icon from "@/components/Icon";
import { SaveDay } from "@/components/SaveRoute";
import { Screen, ScreenHead } from "@/components/Screen";
import { dayContext, dayNo, hasRouteFile, short } from "@/lib/tripSteps";
import { units } from "@/lib/myUnits";
import { loadTrip } from "@/lib/trips";

/**
 * The day's route as a GPX file, and what to do with it in the rider's own navigation app, whichever that is (Jesse, Jan 1; until then it was Beeline
 * only, hence the address of this screen, which stays so that open screens keep working).
 */
export default async function RouteFile({ params, searchParams }: { params: Promise<{ id: string; leg: string }>; searchParams: Promise<{ save?: string; back?: string }> }) {
  const { id, leg: legId } = await params, { save, back } = await searchParams;
  const t = await loadTrip(+id), c = t && dayContext(t, legId);
  const base = `/trips/${id}/day/${legId}`;
  if (!t || !c) redirect(`/trips/${id}`);
  if (!hasRouteFile(c.leg)) redirect(base);
  const u = await units();
  const steps = [
    ["Find the file", "It's in your phone's downloads. Its name ends in .gpx."],
    ["Import it in your navigation app", "Look for Import GPX in its menu, or tap the file and pick the app. Beeline, calimoto and OsmAnd can do this. Google Maps and Waze can't at this stage."],
    ["Check the route, and save it", `It should be about ${u.d(c.leg.fuel!.route_km)}. If it asks, choose Turn-by-turn. Do this while you have internet.`],
  ];
  return (
    <>
      <ScreenHead back={back === "today" ? `/trips/${id}/today` : base} title="GPX file for your navigation app" sub={`${dayNo(c.start, c.leg.day)}, ${short(c.leg.from_place.name)} to ${short(c.leg.to_place.name)}`} />
      <Screen className="space-y-1.5 !pb-24">
        <SaveDay legId={c.leg.id} auto={save === "1"}>
          <ol>
            {steps.map(([title, text], i) => (
              <li key={title} className="flex gap-3.5 py-2">
                <span aria-hidden className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-ink text-[17px] font-bold text-white">{i + 1}</span>
                <span className="min-w-0"><span className="block text-[18px] leading-snug font-semibold">{title}</span><span className="block leading-snug text-muted">{text}</span></span>
              </li>
            ))}
          </ol>
          {c.leg.fuel!.stops.length > 0 && <p className="flex gap-3 rounded-[14px] bg-[#f4f4f3] px-3.5 py-3 leading-snug"><Icon name="fuel" />Your fuel stops aren&apos;t in the file. You find them here, on the day&apos;s screen.</p>}
        </SaveDay>
        <div><Link href={`${base}/beeline/parts${back === "today" ? "?back=today" : ""}`} className="lnk">Your app can&apos;t load the route?</Link></div>
      </Screen>
    </>
  );
}
