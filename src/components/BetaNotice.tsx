"use client";

import { understood } from "@/app/accountActions";
import { useWork } from "@/lib/useWork";
import Door, { Sand } from "./Door";
import { Busy } from "./Spinner";

/** Every new rider sees this once, before anything else (Jesse, Dec 26). */
export default function BetaNotice() {
  const [pending, work] = useWork();
  return (
    <Door title="This app is in Beta" sub="Please read this first.">
      <p className="text-[17px] leading-snug">Beta means that the app is still being tested. It works, but errors may occur.</p>
      <Sand title="Check before you ride"><p>Check fuel stops and distances yourself before you rely on them. A station can be closed, or a road can be longer than the app says.</p></Sand>
      <p className="leading-snug">Is something wrong or unclear? Tell the person who invited you. It helps to make the app better.</p>
      <button type="button" className="btn mt-auto w-full" disabled={pending} onClick={() => work(async () => { await understood(); })}>{pending ? <Busy>One moment</Busy> : "I understand"}</button>
    </Door>
  );
}
