import { redirect } from "next/navigation";
import RoadForm from "@/components/RoadForm";
import { Screen, ScreenHead } from "@/components/Screen";
import { dayContext, short } from "@/lib/tripSteps";
import { loadTrip } from "@/lib/trips";
import { units } from "@/lib/myUnits";

/** "What is this road like?": a rider who knows a part of the day's road says so (Jesse, Dec 27). */
export default async function Road({ params, searchParams }: { params: Promise<{ id: string; leg: string }>; searchParams: Promise<{ from?: string; to?: string; is?: string; back?: string }> }) {
  const u = await units();
  const { id, leg: legId } = await params, q = await searchParams;
  const t = await loadTrip(+id);
  const leg = t && dayContext(t, legId)?.leg;
  if (!leg) redirect(`/trips/${id}`);
  const back = q.back === "today" ? `/trips/${id}/today` : `/trips/${id}/day/${leg.id}`;
  const from = Number(q.from), to = Number(q.to), km = leg.fuel?.route_km ?? 0;
  if (!leg.fuel?.surface || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to > km || from >= to) redirect(back);
  return (
    <>
      <ScreenHead back={back} title="What is this road like?" sub={`${short(leg.from_place.name)} to ${short(leg.to_place.name)}, ${from ? `from ${u.n(from)}` : "from the start"} to ${u.d(to)}`} />
      <Screen className="space-y-5 !pb-24"><RoadForm legId={leg.id} from={from} to={to} most={km} is={q.is === "tar" || q.is === "gravel" ? q.is : "unknown"} back={back} /></Screen>
    </>
  );
}
