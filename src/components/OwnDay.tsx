"use client";

import { useRouter } from "@/lib/useGo";
import { useState } from "react";
import { ownMost, ownWrong } from "@/lib/limits";
import ChangeTrip from "./ChangeTrip";
import { kmOf, KmField } from "./OwnKm";
import { useUnits } from "./UnitsProvider";

/** The rider's own maximum for this one day (Jesse, Dec 27). `current`: the km a day it has without one; `most`: what the bike can do. */
export default function OwnDay({ tripId, legId, base, day, to, km, own, current, most }: {
  tripId: number; legId: number; base: string; day: string; to: string; km: number | null; own: number | null; current: number; most: number;
}) {
  const u = useUnits();
  const router = useRouter();
  const [text, setText] = useState(own ? String(u.n(own)) : "");
  const [clear, setClear] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const value = kmOf(text, u, own), fits = value != null && km != null && km <= ownMost(value);
  return (
    <ChangeTrip tripId={tripId} change={{ day: legId, own: clear ? null : value }} undo="Keep the day as it was" onUndo={() => {}}
      busyText={clear || fits ? "Saving…" : "Looking for a closer town for the night. This can take a minute…"} onDone={() => router.push(base)}>
      {(save) => clear ? (
        <div className="space-y-3">
          <p>{day} goes back to up to {u.d(current)} a day. The towns you sleep in stay.</p>
          <button type="button" className="btn w-full" onClick={save}>Take off the maximum</button>
          <button type="button" className="lnk" onClick={() => setClear(false)}>Keep it</button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <KmField label={`Max ${u.Name.toLowerCase()} for this day`} value={text} onChange={(v) => { setHint(null); setText(v); }} />
            <p className="text-[15px] text-muted">Currently up to {u.d(own ?? current)} a day</p>
          </div>
          {hint && <p role="alert" className="font-semibold text-alert">{hint}</p>}
          <button type="button" className="btn w-full" disabled={value === own && own != null} onClick={() => { const wrong = ownWrong(value, most, u); if (wrong) setHint(wrong); else save(); }}>Save</button>
          <p className="text-[15px] leading-snug text-muted">
            This is for {day.toLowerCase()} only. {fits ? `The day is ${u.d(km!)}, so it still ends in ${to}.` : `The app chooses a closer town for the night, and you ride on to ${to} the next day at your usual pace. The trip gets a day longer, and you choose whether to end later or leave earlier. You can undo it.`} The app avoids motorways on this day.
          </p>
          {own != null && <button type="button" className="lnk" onClick={() => setClear(true)}>Go back to the usual pace for this day</button>}
        </div>
      )}
    </ChangeTrip>
  );
}
