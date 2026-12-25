"use client";

import type { Visit } from "@/lib/types";

export type StopKind = "through" | Visit | "sleep";
const KINDS: [StopKind, string][] = [["through", "Just ride through"], ["2h", "Visit, about 2 hours"], ["half", "Visit, half a day"], ["sleep", "Sleep there"]];
const NOTE: Partial<Record<StopKind, string>> = { "2h": "You ride a quarter less that day.", half: "You ride half as far that day." };

/** What the rider does in a town on the way (Jesse, Dec 25): only visits and nights cost riding time. */
export default function StopFor({ town, value, onChange }: { town: string; value: StopKind; onChange: (k: StopKind) => void }) {
  return (
    <div role="group" aria-label={`What will you do in ${town}?`} className="space-y-1.5">
      <div className="flex flex-wrap gap-2">
        {KINDS.map(([k, text]) => <button key={k} type="button" aria-pressed={value === k} className={`chip ${value === k ? "chip-on" : ""}`} onClick={() => onChange(k)}>{text}</button>)}
      </div>
      {NOTE[value] && <p className="muted">{NOTE[value]}</p>}
    </div>
  );
}
