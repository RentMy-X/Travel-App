"use client";

import { useState } from "react";
import { takeDayOff } from "@/app/accountActions";
import { useWork } from "@/lib/useWork";
import { Problem } from "./Fields";
import { Busy } from "./Spinner";

/** An admin takes a riding day off the count when the feedback is nonsense, with the reason that the rider sees (Jesse, Jan 1). `off`: it is, and why. */
export default function TakeDayOff({ who, day, off, until }: { who: number; day: string; off: string | null; until: string | null }) {
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState("We couldn't read your feedback.");
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  const save = (reason: string | null) => work(async () => { setError(null); const r = await takeDayOff(who, day, reason); if (r.error) setError(r.error); else setOpen(false); });
  if (off) return (
    <div className="space-y-2.5">
      <p className="rounded-xl bg-sand px-3.5 py-3 leading-snug break-words"><b>Taken off the count:</b> {off} The rider can write better feedback until {until}.</p>
      <button type="button" className="btn-ghost w-full" disabled={pending} onClick={() => save(null)}>{pending ? <Busy>Saving</Busy> : "Count this day again"}</button>
      <Problem>{error}</Problem>
    </div>
  );
  if (!open) return <button type="button" className="btn-ghost w-full" onClick={() => setOpen(true)}>Don&apos;t count this day</button>;
  return (
    <div className="space-y-2.5">
      <label className="block"><span className="h2 mb-2 block">Why doesn&apos;t this day count?</span>
        <textarea className="input min-h-[72px] !border-[#b9bcbe] !text-[17px]" maxLength={300} value={why} onChange={(e) => { setError(null); setWhy(e.target.value); }} /></label>
      <p className="text-[15px] leading-snug text-muted">The rider sees this in the app.</p>
      <Problem>{error}</Problem>
      <button type="button" className="btn w-full" disabled={pending} onClick={() => save(why)}>{pending ? <Busy>Saving</Busy> : "Don't count this day"}</button>
      <button type="button" className="lnk w-full justify-center" disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
    </div>
  );
}
