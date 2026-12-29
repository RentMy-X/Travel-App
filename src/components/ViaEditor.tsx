"use client";

import { useState } from "react";
import { useRouter } from "@/lib/useGo";
import { useWork } from "@/lib/useWork";
import { setLegVia } from "@/app/actions";
import type { Place } from "@/lib/types";
import { sleepHref } from "./LongDay";
import PlacePicker, { useTodos } from "./PlacePicker";
import { Busy } from "./Spinner";
import StopFor, { type StopKind } from "./StopFor";

type Row = { place: Place | null; kind: StopKind };

/** Towns on a day: visit them, ride through them (so the app's route matches the one in the GPS) or sleep there. */
export default function ViaEditor({ legId, start, base }: { legId: number; start: Place[]; base: string }) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(start.length ? start.map((place) => ({ place, kind: place.visit ?? "through" })) : [{ place: null, kind: "through" }]);
  const [error, setError] = useState<string | null>(null);
  const [pending, run] = useWork();
  // A town that was looked for but not chosen would be left out without a word: Save waits for it.
  const [todos, onTodo] = useTodos();
  const open = rows.findIndex((r, i) => !r.place && todos[i]);
  const missing = open < 0 ? null : `To save, first ${todos[open]}${rows.length > 1 ? ` under Town ${open + 1}` : ""}`;
  const set = (i: number, r: Partial<Row>) => { setError(null); setRows(rows.map((x, j) => (j === i ? { ...x, ...r } : x))); };
  const save = () => {
    const filled = rows.filter((r): r is Row & { place: Place } => !!r.place);
    const nights = filled.filter((r) => r.kind === "sleep");
    if (nights.length > 1) return setError("Add one night at a time: save the first one, then open the next day.");
    run(async () => {
      setError(null);
      try {
        await setLegVia(legId, filled.filter((r) => r.kind !== "sleep").map(({ place, kind }) => {
          const { visit, go, scenic, side, ...own } = place;
          const old = kind === "through" ? { ...own, ...(scenic ? { scenic } : {}), ...(side ? { side } : {}) } : own; // a visit is the rider's own
          // Added here by hand: the rider wants to pass it on this day, wherever the trip has been before.
          const p = start.includes(place) ? old : { ...old, back: true };
          return kind === "2h" || kind === "half" ? { ...p, visit: kind, ...(go && visit === kind ? { go } : {}) } : p;
        }));
        // A night splits the day in two, which has its own screen.
        router.push(nights.length ? sleepHref(base, nights[0].place) : base);
      } catch { setError("That didn't go through. Reload the page and try again."); }
    });
  };
  return (
    <div className="space-y-5">
      {rows.map((r, i) => (
        <div key={i} className="space-y-2.5">
          <PlacePicker label={rows.length > 1 ? `Town ${i + 1}` : "Town or place"} value={r.place} onTodo={(t) => onTodo(String(i), t)} onChange={(place) => set(i, { place })} onRemove={() => setRows(rows.filter((_, j) => j !== i))} />
          {r.place && <StopFor town={r.place.name.split(",")[0]} value={r.kind} onChange={(kind) => set(i, { kind })} />}
        </div>
      ))}
      <button type="button" className="lnk" onClick={() => setRows([...rows, { place: null, kind: "through" }])}>Add another place</button>
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      {missing && <p role="status" className="font-semibold">{missing}</p>}
      <button type="button" className="btn w-full" disabled={pending || !!missing} onClick={save}>{pending ? <Busy>Saving…</Busy> : "Save"}</button>
      <p className="muted text-center">The route and fuel stops are planned again by themselves.</p>
    </div>
  );
}
