"use client";

import { useEffect, useState } from "react";
import { answerRide } from "@/app/accountActions";
import type { OpenDay } from "@/lib/beta";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import { Busy } from "./Spinner";

/** "Did you ride today?", one day at a time. Today's question comes in the afternoon, also when the app was open all day. */
export default function RideQuestion({ days, need }: { days: OpenDay[]; need: number }) {
  const [now, setNow] = useState(0);
  const [said, setSaid] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean | null>(null);
  const [pending, work] = useWork();
  useEffect(() => {
    const look = () => setNow(Date.now());
    look();
    const timer = setInterval(look, 60_000);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, []);
  const d = now ? days.find((x) => x.at <= now) : undefined;
  const answer = (rode: boolean) => { setBusy(rode); work(async () => {
    setError(null);
    const r = await answerRide(d!.day, rode);
    if ("error" in r) setError(r.error);
    else setSaid(!rode ? null : r.ridden >= need ? `Thank you. Your ${need} riding days are done.` : `Thank you. That is ${r.ridden} of ${need} riding days.`);
  }); };
  return (
    <>
      <div role="status" className="empty:hidden">{said && <p className="rounded-xl bg-[#dcfce7] px-3.5 py-3 text-[17px] font-semibold text-[#14532d]">{said}</p>}</div>
      <Problem>{error}</Problem>
      {d && (
        <section className="rounded-[18px] bg-sand p-[18px]">
          <h2 className="text-[21px] leading-tight font-bold">{d.label ? `Did you ride on ${d.label}?` : "Did you ride today?"}</h2>
          <p className="mt-1 mb-3.5 leading-snug">{d.route}</p>
          <div className="flex gap-3">
            <button type="button" className="btn flex-1" disabled={pending} onClick={() => answer(true)}>{pending && busy ? <Busy>Saving</Busy> : "Yes"}</button>
            <button type="button" className="btn-ghost flex-1 !border-[#b9bcbe] !text-[18px]" disabled={pending} onClick={() => answer(false)}>{pending && !busy ? <Busy>Saving</Busy> : "No"}</button>
          </div>
        </section>
      )}
    </>
  );
}
