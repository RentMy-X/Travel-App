import { daysBetween } from "@/lib/dates";
import { days, short } from "@/lib/tripSteps";
import type { Leg, Stay } from "@/lib/types";
import { samePlace, VISIT_TEXT } from "@/lib/visits";

/**
 * The places the rider entered, in order, while the app still chooses the towns in between (Jesse, Dec 26). Without day
 * numbers: how many days it takes is not known yet, and showing days now is confusing.
 */
export default function TripStops({ legs, stays }: { legs: Leg[]; stays: Stay[] }) {
  if (!legs.length) return null;
  const home = legs[0].from_place, end = legs[legs.length - 1].to_place;
  const stops: { name: string; sub: string; small?: boolean }[] = [{ name: short(home.name), sub: "Start" }];
  for (const l of legs) {
    for (const v of l.via) stops.push({ name: short(v.name), sub: v.visit ? `Visit, ${VISIT_TEXT[v.visit]}` : "On the way", small: true });
    const s = stays.find((x) => x.check_in === l.day && x.place.name === l.to_place.name);
    const last = l === legs[legs.length - 1];
    stops.push({
      name: short(l.to_place.name),
      sub: s ? days(daysBetween(s.check_in, s.check_out), "night") : last ? (samePlace(home, end) ? "Back home" : "End") : "Stop",
    });
  }
  return (
    <section>
      <h2 className="text-[17px] font-bold">Your stops</h2>
      <p className="text-[15px] leading-snug text-muted">The towns in between and the days appear here once they are chosen.</p>
      <ol className="mt-3">
        {stops.map((s, i) => (
          <li key={i} className="relative flex gap-3.5 pb-5 last:pb-0">
            {i < stops.length - 1 && <span aria-hidden className="absolute top-3 bottom-[-12px] left-[7px] w-0.5 bg-line" />}
            <span aria-hidden className={`relative mt-1 size-4 shrink-0 rounded-full border-[3px] ${s.small ? "border-[#8a8d90] bg-paper" : "border-sea bg-paper"}`} />
            <span className="min-w-0">
              <span className="block text-[17px] leading-snug font-semibold break-words">{s.name}</span>
              <span className="block text-[15px] leading-snug text-muted">{s.sub}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
