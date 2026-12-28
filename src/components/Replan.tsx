"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { applyReplan } from "@/app/actions";
import { fmtRange } from "@/lib/dates";
import { Busy } from "./Spinner";
import type { Replan as Plan } from "@/lib/replan";
import { useUnits } from "./UnitsProvider";

/**
 * "Plan the stops again": works out new overnight stops for the trip's bike, shows the old and new plan side by side,
 * and changes nothing until the rider picks what to do with the days saved or needed. "Keep the old plan" is always there.
 */
export default function Replan({ tripId, bikeName, onClose }: { tripId: number; bikeName: string; onClose: () => void }) {
  const u = useUnits();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [keep, setKeep] = useState<string[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, run] = useWork();

  const work = async (k: string[] | null) => {
    setLoading(true); setError(null);
    try {
      const r = await fetch(`/api/trips/${tripId}/replan`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(k ? { keep: k } : {}), signal: AbortSignal.timeout(280000) });
      const j = await r.json();
      if (!r.ok) setError(j.error ?? "That didn't work. Try again.");
      else { setPlan(j); setKeep(j.movable.filter((m: Plan["movable"][number]) => m.keep).map((m: Plan["movable"][number]) => String(m.stayId))); }
    } catch {
      setError("That took too long. Try again in a minute.");
    } finally { setLoading(false); }
  };

  if (done) return <p className="text-sm font-medium text-sea">✓ {done}</p>;

  if (!plan && !loading && !error)
    return (
      <div className="space-y-2 rounded-xl bg-sand p-3 text-sm">
        <p>Plan the overnight stops again for the <b>{bikeName}</b>? You will see the new plan first; nothing changes until you accept it.</p>
        <div className="flex gap-2">
          <button type="button" className="btn flex-1" onClick={() => work(null)}>Show me the new plan</button>
          <button type="button" className="btn-ghost" onClick={onClose}>Keep the old plan</button>
        </div>
      </div>
    );

  return (
    <div className="space-y-3 rounded-xl bg-sand p-3 text-sm">
      {loading && <p className="muted"><Busy>Finding towns along your route… this can take a minute.</Busy></p>}
      {error && (
        <>
          <p className="text-alert">{error}</p>
          <div className="flex gap-2">
            <button type="button" className="btn flex-1" onClick={() => work(keep)}>Try again</button>
            <button type="button" className="btn-ghost" onClick={onClose}>Keep the old plan</button>
          </div>
        </>
      )}
      {plan && !loading && !error && (plan.unplanned ? (
        <>
          <p>{plan.unplanned}</p>
          <button type="button" className="btn-ghost w-full" onClick={onClose}>Close</button>
        </>
      ) : (
        <>
          <p className="font-semibold">New plan for the {bikeName} ({u.d(plan.limit)} a day)</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg bg-paper p-2"><p className="muted text-xs">Currently</p><p><b>{plan.old.ridingDays}</b> riding days</p><p>longest {u.d(plan.old.longest, true)}</p></div>
            <div className="rounded-lg bg-paper p-2"><p className="muted text-xs">New</p><p><b>{plan.next.ridingDays}</b> riding days</p><p>longest {u.d(plan.next.longest, true)}</p></div>
          </div>
          {!plan.changed ? (
            <p>Your stops already fit the {bikeName}&apos;s {u.d(plan.limit)} a day. Nothing needs to change.</p>
          ) : (
            <ol className="space-y-1">
              {plan.next.days.map((d, i) => (
                <li key={i} className={d.isNew ? "" : "muted"}>
                  {d.from} → <b className={d.isNew ? "" : "font-normal"}>{d.to}</b> · {u.d(d.km, true)}{d.isNew ? " · new" : ""}
                  {d.warn && <span className="font-bold text-alert"> · {u.say(d.warn)}</span>}
                </li>
              ))}
            </ol>
          )}
          {plan.warnings.map((w, i) => <p key={i} className="font-bold text-alert">{u.say(w)}</p>)}
          <p className="muted text-xs">{plan.destination}, stops of 2 or more nights and the start and end stay where they are. Days that don&apos;t change keep their route and fuel stops.</p>
          {plan.movable.length > 0 && (
            <div className="space-y-1">
              <p className="label">1-night stops the app may move. Tap one to keep it.</p>
              <div className="flex flex-wrap gap-2">
                {plan.movable.map((m) => {
                  const on = keep?.includes(String(m.stayId));
                  return (
                    <button key={m.stayId} type="button" className={`chip ${on ? "chip-on" : ""}`}
                      onClick={() => setKeep((k) => (on ? (k ?? []).filter((x) => x !== String(m.stayId)) : [...(k ?? []), String(m.stayId)]))}>
                      {on ? "Keep " : ""}{m.name}
                    </button>
                  );
                })}
              </div>
              {JSON.stringify([...(keep ?? [])].sort()) !== JSON.stringify(plan.movable.filter((m) => m.keep).map((m) => String(m.stayId)).sort()) && (
                <button type="button" className="btn-ghost w-full" onClick={() => work(keep)}>Work it out again with these kept</button>
              )}
            </div>
          )}
          {plan.changed && (
            <div className="space-y-2">
              {plan.delta !== 0 && (
                <p className="label">{plan.delta < 0 ? `This saves ${-plan.delta} riding day${plan.delta < -1 ? "s" : ""}. What should happen with ${plan.delta < -1 ? "them" : "it"}?` : `This needs ${plan.delta} more riding day${plan.delta > 1 ? "s" : ""}. Where should ${plan.delta > 1 ? "they" : "it"} go?`}</p>
              )}
              {pending ? <p className="muted"><Busy>Saving the new plan…</Busy></p> : plan.choices.map((c) => (
                <button key={c.key} type="button" className="btn w-full"
                  onClick={() => run(async () => {
                    const r = await applyReplan(tripId, plan, c.key);
                    if (r.error) setError(r.error);
                    else setDone(`New plan saved: ${fmtRange(c.start, c.end)}. The new days are being planned.`);
                  })}>
                  {c.label}: {fmtRange(c.start, c.end)}
                </button>
              ))}
            </div>
          )}
          <button type="button" className="btn-ghost w-full" disabled={pending} onClick={onClose}>Keep the old plan</button>
        </>
      ))}
    </div>
  );
}
