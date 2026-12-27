"use client";

import { useState } from "react";
import { saveLevel } from "@/app/actions";
import { type Level, LEVELS, levelName } from "@/lib/levels";
import { useWork } from "@/lib/useWork";
import Option from "./Option";
import { Busy } from "./Spinner";

/** How used the rider is to gravel (Jesse, Dec 27). No speeds here: those are the app's own business. */
export default function LevelForm({ level, chosen }: { level: Level; chosen: boolean }) {
  const [pick, setPick] = useState(level);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, run] = useWork();
  return (
    <div className="space-y-3">
      <p>How experienced are you on gravel roads? The app plans your days with gravel to suit your level.</p>
      {LEVELS.map((l) => <Option key={l.v} on={pick === l.v} pick={() => { setPick(l.v); setSaved(false); }} title={l.t} sub={l.s} />)}
      {!chosen && <p className="muted">The app currently counts you as a beginner, until you choose.</p>}
      <button type="button" className="btn w-full" disabled={pending || (chosen && pick === level)}
        onClick={() => run(async () => {
          setError(null);
          try { const r = await saveLevel(pick); if (r.error) setError(r.error); else setSaved(true); } catch { setError("Not saved. Check your connection and try again."); }
        })}>
        {pending ? <Busy>Saving…</Busy> : "Save"}
      </button>
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      {saved && <p role="status" className="font-semibold">Saved. You ride as: {levelName(pick)}.</p>}
      <p className="muted">It counts for all your trips, also the ones you have already planned. Your towns stay, and days that become too long are marked. On a trip in a group you can give the lowest level in the group, under Trip details.</p>
    </div>
  );
}
