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
      <p className="text-[17px] leading-snug">Beta means that the app is still being tested, and it makes mistakes. Use it to plan, but check the plan yourself before you ride.</p>
      <Sand title="Check before you ride">
        <p><b>Fuel:</b> a Refueling Point can be closed, out of fuel or not there at all. Fill up earlier if you aren&apos;t sure of the next one.</p>
        <p><b>Riding time:</b> the times are estimates, without your stops. Gravel, traffic, roadworks and bad weather take longer. Plan to arrive before dark.</p>
        <p><b>Gravel:</b> the app can miss a gravel section, or show tar as gravel. It doesn&apos;t know the condition of a road, and rain can change it within hours.</p>
        <p><b>Borders:</b> the app doesn&apos;t check opening hours, visas or the papers you need. Check those before you leave.</p>
      </Sand>
      <p className="leading-snug"><b>On the road, you decide.</b> If a road or a distance doesn&apos;t feel safe, stop or turn around, whatever the app says. Don&apos;t use the app while you ride.</p>
      <p className="leading-snug">Is something wrong or unclear? Tap &quot;Report a problem&quot; in Settings or on a trip.</p>
      <button type="button" className="btn mt-auto w-full" disabled={pending} onClick={() => work(async () => { await understood(); })}>{pending ? <Busy>One moment</Busy> : "I understand"}</button>
    </Door>
  );
}
