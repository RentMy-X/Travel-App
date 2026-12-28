import Link from "next/link";
import { redirect } from "next/navigation";
import Icon from "@/components/Icon";
import { SaveDay } from "@/components/SaveRoute";
import { Screen, ScreenHead } from "@/components/Screen";
import { dayContext, dayNo, hasBeeline, short } from "@/lib/tripSteps";
import { loadTrip } from "@/lib/trips";

const STEPS = [
  ["Open the file", "Tap it in your phone's downloads, and pick Beeline."],
  ["Choose Turn-by-turn", "Beeline then tells you every turn on this road."],
  ["Tap Save, or Go to ride", "Do this at home, while you have internet."],
];

/** "Send to Beeline" (Jesse, Dec 27): the day's route is saved as a file, and this says what to do with it. */
export default async function Beeline({ params, searchParams }: { params: Promise<{ id: string; leg: string }>; searchParams: Promise<{ save?: string; back?: string }> }) {
  const { id, leg: legId } = await params, { save, back } = await searchParams;
  const t = await loadTrip(+id), c = t && dayContext(t, legId);
  const base = `/trips/${id}/day/${legId}`;
  if (!t || !c) redirect(`/trips/${id}`);
  if (!hasBeeline(c.leg)) redirect(base);
  return (
    <>
      <ScreenHead back={back === "today" ? `/trips/${id}/today` : base} title="Send to Beeline" sub={`${dayNo(c.start, c.leg.day)}, ${short(c.leg.from_place.name)} to ${short(c.leg.to_place.name)}`} />
      <Screen className="space-y-3 !pb-24">
        <SaveDay legId={c.leg.id} auto={save === "1"}>
          <ol>
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex gap-3.5 py-3">
                <span aria-hidden className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-ink text-[17px] font-bold text-white">{i + 1}</span>
                <span className="min-w-0"><span className="block text-[18px] leading-snug font-semibold">{title}</span><span className="block leading-snug text-muted">{text}</span></span>
              </li>
            ))}
          </ol>
          {c.leg.fuel!.stops.length > 0 && <p className="flex gap-3 rounded-[14px] bg-[#f4f4f3] px-3.5 py-3 leading-snug"><Icon name="fuel" />Beeline doesn&apos;t show your fuel stops. You find them here, on the day&apos;s screen.</p>}
        </SaveDay>
        <div><Link href={`${base}/beeline/parts${back === "today" ? "?back=today" : ""}`} className="lnk">Beeline can&apos;t load the route?</Link></div>
      </Screen>
    </>
  );
}
