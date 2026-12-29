"use client";

import { OWN_LEAST } from "@/lib/limits";
import { useUnits } from "./UnitsProvider";
import type { Units } from "@/lib/units";

/** What is typed in, as a number of km. `was`: the km the field opened with. */
export const kmOf = (text: string, u: Units, was?: number | null) => (/^\d+$/.test(text.trim()) ? u.typed(+text, was) : null);

/** The rider's own most km (Jesse, Dec 27), for a trip or for one day. */
export function KmField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const u = useUnits();
  return (
    <label className="block">
      <span className="label !text-[15px]">{label}</span>
      <span className="relative block">
        <input className="input !pr-16" inputMode="numeric" autoComplete="off" placeholder={`From ${u.n(OWN_LEAST)}`} maxLength={4} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />
        <span aria-hidden className="absolute inset-y-0 right-4 flex items-center text-muted">{u.unit}</span>
      </span>
    </label>
  );
}

/** The third pace: the rider's own maximum, with its field inside the box once it is chosen. */
export function OwnOption({ on, pick, value, onChange, note, noteClass = "" }: { noteClass?: string; on: boolean; pick: () => void; value: string; onChange: (v: string) => void; note?: React.ReactNode }) {
  const u = useUnits();
  return (
    <div className={`rounded-[14px] border-2 ${on ? "border-sea" : "border-line"}`}>
      <button type="button" aria-pressed={on} onClick={pick} className="flex min-h-[64px] w-full items-center gap-3.5 px-3.5 py-2.5 text-left">
        <span aria-hidden className={`flex size-[22px] shrink-0 items-center justify-center rounded-full border-2 ${on ? "border-sea" : "border-[#8a8d90]"}`}>{on && <span className="size-2.5 rounded-full bg-sea" />}</span>
        <span><span className="block text-[17px] leading-snug font-semibold">My own maximum</span><span className="block text-[15px] leading-snug text-muted">Ride slowly, with enough time to stop and explore</span></span>
      </button>
      {on && <div id="own-km" className="flex flex-col gap-2.5 px-3.5 pb-3.5"><KmField label={`Max ${u.Name.toLowerCase()} per day`} value={value} onChange={onChange} />{note && <p className={`text-[15px] leading-snug text-muted ${noteClass}`}>{note}</p>}</div>}
    </div>
  );
}
