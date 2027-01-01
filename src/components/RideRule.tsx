"use client";

import { seenRideRule } from "@/app/accountActions";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { Busy } from "./Spinner";

/** Told once to riders who joined before it: a riding day needs feedback (Jesse, Jan 1). `day`: one they confirmed already, with the last day for it. */
export default function RideRule({ day, until }: { day?: string; until?: string }) {
  const router = useRouter();
  const [pending, work] = useWork();
  const close = (to?: string) => work(async () => { await seenRideRule(); if (to) router.push(to); });
  return (
    <section className="rounded-[18px] bg-sand p-[18px]">
      <h2 className="text-[21px] leading-tight font-bold">New: short feedback on each riding day</h2>
      <p className="mt-1 mb-3.5 leading-snug">A riding day now counts for your 6 free months once you&apos;ve answered three short questions about it.{day && ` For days you've already confirmed, you can do that until ${until}.`}</p>
      {day && <button type="button" className="btn mb-3 w-full" disabled={pending} onClick={() => close(`/beta-test/ride/${day}`)}>Give feedback</button>}
      <button type="button" className="btn-ghost w-full !border-[#b9bcbe] !text-[18px]" disabled={pending} onClick={() => close()}>{pending ? <Busy>One moment</Busy> : day ? "Later" : "OK"}</button>
    </section>
  );
}
