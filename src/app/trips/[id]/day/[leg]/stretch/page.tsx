import { redirect } from "next/navigation";
import { Screen, ScreenHead } from "@/components/Screen";
import StretchMap from "@/components/StretchMap";
import { stretchOf } from "@/lib/nav";
import { dayContext, short } from "@/lib/tripSteps";
import { loadTrip } from "@/lib/trips";
import { units } from "@/lib/myUnits";

const TITLE: Record<string, string> = { twisty: "Twisty road", gravel: "Gravel road", tar: "Tar road, your answer" };

/** A twisty or gravel part of the day's road on our own map, zoomed in (Jesse, Dec 28). */
export default async function Stretch({ params, searchParams }: { params: Promise<{ id: string; leg: string }>; searchParams: Promise<{ from?: string; to?: string; is?: string; back?: string }> }) {
  const u = await units();
  const { id, leg: legId } = await params, q = await searchParams;
  const t = await loadTrip(+id);
  const leg = t && dayContext(t, legId)?.leg;
  if (!leg) redirect(`/trips/${id}`);
  const back = q.back === "today" ? `/trips/${id}/today` : `/trips/${id}/day/${leg.id}`;
  const from = Number(q.from), to = Number(q.to), f = leg.fuel;
  if (!f || f.line.length < 2 || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > f.route_km || from >= to) redirect(back);
  return (
    <>
      <ScreenHead back={back} title={TITLE[q.is ?? ""] ?? "Surface unknown"} sub={`${u.gap(to, from)}, ${from ? `from ${u.n(from)}` : "from the start"} to ${u.d(to)}. ${short(leg.from_place.name)} to ${short(leg.to_place.name)}`} />
      <Screen className="!px-0 !pb-24"><StretchMap legId={leg.id} from={from} to={to} rough={stretchOf(f.line, f.route_km, [from, to], true)} day={f.line} stops={f.stops} /></Screen>
    </>
  );
}
