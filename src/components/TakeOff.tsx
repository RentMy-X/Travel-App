"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { takeOffItem } from "@/app/actions";
import AdminBox from "./AdminBox";
import { Busy } from "./Spinner";
import { useWork } from "@/lib/useWork";

/** Take an item off the packing list: this trip only, or later trips too. */
export default function TakeOff({ id, back, admin }: { id: number; back: string; admin: boolean }) {
  const [future, setFuture] = useState(false);
  const [def, setDef] = useState(false);
  const [pending, work] = useWork();
  const router = useRouter();
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="sr-only">Take it off</legend>
        {([[false, "Only for this trip", "It is back on your next trip"], [true, "For this and all future trips", "Trips you are already packing for stay as they are"]] as const).map(([v, l, sub]) => (
          <label key={l} className="flex min-h-14 cursor-pointer items-center gap-3.5 py-1.5 text-[17px] leading-snug">
            <input type="radio" name="off" className="size-6 shrink-0 accent-sea" checked={future === v} onChange={() => { setFuture(v); setDef(false); }} />
            <span>{l}<span className="block text-[15px] text-muted">{sub}</span></span>
          </label>
        ))}
      </fieldset>
      {admin && future && <AdminBox checked={def} onChange={setDef} title="Take it off the Default list too" sub="New riders no longer start with it. Riders who already have it keep it." />}
      <div className="space-y-1 text-center">
        <button type="button" className="btn w-full" disabled={pending} onClick={() => work(async () => { await takeOffItem(id, future, def); router.push(back); })}>{pending ? <Busy>Taking it off…</Busy> : "Take it off"}</button>
        <Link href={back} className="lnk">Keep it</Link>
      </div>
    </div>
  );
}
