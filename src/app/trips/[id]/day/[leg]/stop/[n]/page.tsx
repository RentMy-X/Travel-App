import { redirect } from "next/navigation";
import FuelStopScreen from "@/components/FuelStopScreen";
import { Screen, ScreenHead } from "@/components/Screen";
import { dayContext, short, stopName } from "@/lib/tripSteps";
import { loadTrip } from "@/lib/trips";
import { units } from "@/lib/myUnits";

export default async function Stop({ params, searchParams }: { params: Promise<{ id: string; leg: string; n: string }>; searchParams: Promise<{ from?: string }> }) {
  const u = await units();
  const { id, leg: legId, n } = await params;
  const t = await loadTrip(+id);
  const leg = t && dayContext(t, legId)?.leg;
  if (!leg) redirect(`/trips/${id}`);
  const back = (await searchParams).from === "today" ? `/trips/${id}/today` : `/trips/${id}/day/${leg.id}`;
  const stops = leg.fuel?.stops ?? [], stop = stops[+n];
  if (!stop) redirect(back);
  return (
    <>
      <ScreenHead back={back} title={`Fuel: ${stopName(stop.name, u)}`} sub={`${u.d(stop.km)} from ${short(leg.from_place.name)}`} />
      <Screen className="space-y-5"><FuelStopScreen legId={leg.id} index={+n} stop={stop} fromKm={+n ? stops[+n - 1].km : 0} back={back} /></Screen>
    </>
  );
}
