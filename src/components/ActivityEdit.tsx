"use client";

import { useState } from "react";
import { addActivity, deleteOption } from "@/app/actions";
import { useWork } from "@/lib/useWork";
import { askConfirm } from "./Confirm";
import { Busy } from "./Spinner";

/** The rider's own activities, to add to and remove from while choosing when to pack an item (Jesse, Dec 30). */
export default function ActivityEdit({ activities, notes, added, removed, done }: {
  activities: string[]; notes: Record<string, string>; added: (a: string) => void; removed: (a: string) => void; done: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [gone, setGone] = useState(""); // being removed
  const [pending, work] = useWork();
  const add = (then?: () => void) => { setGone(""); return work(async () => { const r = await addActivity(name); if (r.error || !r.value) return setError(r.error ?? "That didn't work. Try again."); setName(""); added(r.value); then?.(); }); };
  const remove = async (a: string) => {
    if (!(await askConfirm({ title: `Remove ${a}?`, question: notes[a] ?? "None of your items are only for this activity, so nothing else changes.", danger: true }))) return;
    setGone(a); setError("");
    work(async () => { await deleteOption("activity", a); removed(a); });
  };
  return (
    <fieldset className="space-y-3">
      <legend className="h2">Your activities</legend>
      <div className="flex flex-wrap gap-2">
        {activities.map((a) => (
          <span key={a} className="chip !pr-1">{a}
            <button type="button" aria-label={`Remove ${a}`} disabled={pending} className="ml-1 flex size-9 items-center justify-center text-muted" onClick={() => remove(a)}>{pending && gone === a ? <Busy>{""}</Busy> : "✕"}</button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input className="input min-w-0 flex-1" aria-label="New activity" placeholder="New activity" maxLength={40} value={name} onChange={(e) => { setName(e.target.value); setError(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (name.trim() && !pending) add(); } }} />
        <button type="button" className="btn-ghost" disabled={pending || !name.trim()} onClick={() => add()}>{pending && !gone ? <Busy>Adding…</Busy> : "Add"}</button>
      </div>
      {error && <p role="alert" className="font-semibold text-alert">{error}</p>}
      <button type="button" className="btn w-full" disabled={pending} onClick={() => (name.trim() ? add(done) : done())}>Done</button>
    </fieldset>
  );
}
