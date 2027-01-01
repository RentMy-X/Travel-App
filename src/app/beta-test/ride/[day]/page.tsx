import Link from "next/link";
import { notFound } from "next/navigation";
import RideFeedback from "@/components/RideFeedback";
import { Screen, ScreenHead } from "@/components/Screen";
import { BETA, counts, dayName, myTest, routeOn, until, waiting } from "@/lib/beta";
import { rideQuestions } from "@/lib/betaForms";
import { today } from "@/lib/dates";

/** The feedback on one riding day, after "Did you ride?" was answered with Yes. */
export default async function Ride({ params, searchParams }: { params: Promise<{ day: string }>; searchParams: Promise<{ trip?: string }> }) {
  const { day } = await params, { trip } = await searchParams, t = await myTest(), d = t?.said.find((x) => x.day === day);
  if (!t?.offer || !d) notFound();
  const isToday = day === today(), title = isToday ? "Your ride today" : `Your ride on ${dayName(day)}`;
  const back = isToday && /^\d+$/.test(trip ?? "") ? `/trips/${trip}/today` : "/";
  if (waiting(t).includes(d)) return <RideFeedback day={day} title={title} route={await routeOn(t, day)} until={dayName(until(day, d.offOn))} questions={rideQuestions(d.gpx, isToday)} back={back} />;
  const n = Math.min(t.ridden, BETA.days);
  return (
    <>
      <ScreenHead back={back} title={title} />
      <Screen className="space-y-5 !pb-24">
        <p className="text-[17px] leading-snug">{counts(d) ? `Thank you, this day counts. That is ${n} of ${BETA.days} riding days.` : !d.rode ? "You said that you didn't ride this day." : n === BETA.days ? `Your ${BETA.days} riding days are done, so this day needs no feedback.` : "It's too late for feedback on this day, so it doesn't count."}</p>
        <Link href={back} className="btn w-full">{back === "/" ? "My Trips" : "Back to today's ride"}</Link>
        <Link href="/beta-test" className="lnk w-full justify-center">See what is done</Link>
      </Screen>
    </>
  );
}
