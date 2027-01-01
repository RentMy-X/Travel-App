import { redirect } from "next/navigation";
import { SavePart } from "@/components/SaveRoute";
import { Screen, ScreenHead } from "@/components/Screen";
import { middleStop } from "@/lib/gpx";
import { dayContext, dayNo, hasRouteFile, short, stopName } from "@/lib/tripSteps";
import { loadTrip } from "@/lib/trips";
import { units } from "@/lib/myUnits";

/** The way out when a navigation app can't load a long day in one go: the same road in two files. */
export default async function Parts({ params, searchParams }: { params: Promise<{ id: string; leg: string }>; searchParams: Promise<{ back?: string }> }) {
  const u = await units();
  const { id, leg: legId } = await params, { back } = await searchParams;
  const t = await loadTrip(+id), c = t && dayContext(t, legId);
  const base = `/trips/${id}/day/${legId}`;
  if (!t || !c) redirect(`/trips/${id}`);
  if (!hasRouteFile(c.leg)) redirect(base);
  const from = short(c.leg.from_place.name), to = short(c.leg.to_place.name), stop = middleStop(c.leg.fuel!), town = stop && stopName(stop.name, u);
  return (
    <>
      <ScreenHead back={`${base}/beeline${back === "today" ? "?back=today" : ""}`} title="Your app can't load the route?" sub={`${dayNo(c.start, c.leg.day)}, ${from} to ${to}`} />
      <Screen className="space-y-3 !pb-24">
        <p className="leading-snug text-muted">A long day can be too much for some apps in one go. Save it in two parts, import both, and open the second one {town ? "at your fuel stop" : "when the first one ends"}.</p>
        <div>
          <SavePart legId={c.leg.id} part={1} sub={town ? `${from} to your fuel stop: ${town}` : `${from} to halfway, about ${u.d(Math.round(c.leg.fuel!.route_km / 2))}`} />
          <SavePart legId={c.leg.id} part={2} sub={town ? `From that fuel stop to ${to}` : `From there to ${to}`} />
        </div>
      </Screen>
    </>
  );
}
