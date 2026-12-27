import { redirect } from "next/navigation";
import PickRoad from "@/components/PickRoad";
import { Screen, ScreenHead } from "@/components/Screen";
import { canChoose, roadLike } from "@/lib/roads";
import { dayContext, dayNo, short } from "@/lib/tripSteps";
import { loadTrip } from "@/lib/trips";

/** "Tar or gravel?" for one day (Jesse, Dec 27): the roads side by side. */
export default async function Roads({ params }: { params: Promise<{ id: string; leg: string }> }) {
  const { id, leg: legId } = await params;
  const t = await loadTrip(+id), c = t && dayContext(t, legId);
  const base = `/trips/${id}/day/${legId}`;
  if (!t || !c) redirect(`/trips/${id}`);
  if (!canChoose(c.leg) || c.leg.mode === "air" || c.leg.mode === "car") redirect(base);
  const from = short(c.leg.from_place.name), to = short(c.leg.to_place.name);
  return (
    <>
      <ScreenHead back={`${base}/change`} title="Tar or gravel?" sub={`${dayNo(c.start, c.leg.day)}, ${from} to ${to}`} />
      <Screen className="space-y-5 !pb-24"><PickRoad legId={c.leg.id} back={base} from={from} to={to} now={roadLike(t.trip, c.leg)} /></Screen>
    </>
  );
}
