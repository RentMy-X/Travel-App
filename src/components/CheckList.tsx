"use client";

import { useOptimistic, useState, useTransition } from "react";
import { addCheck, setCheck } from "@/app/actions";

export default function CheckList({ tripId, checks }: { tripId: number; checks: { id: number; text: string; done: boolean }[] }) {
  const [list, patch] = useOptimistic(checks, (s, p: { id: number; done: boolean }) => s.map((c) => (c.id === p.id ? { ...c, done: p.done } : c)));
  const [, start] = useTransition();
  const [text, setText] = useState("");
  const [remember, setRemember] = useState(true);
  const done = list.filter((c) => c.done).length;
  return (
    <>
      <p className="muted">Pre-departure checks for this kind of travel. {done}/{list.length} done.</p>
      <ul className="card divide-y divide-line p-0">
        {list.map((c) => (
          <li key={c.id}>
            <label className="flex items-center gap-3 px-4 py-3">
              <input type="checkbox" className="size-6 accent-sea" checked={c.done}
                onChange={(e) => start(async () => { patch({ id: c.id, done: e.target.checked }); await setCheck(c.id, e.target.checked); })} />
              <span className={c.done ? "text-muted line-through" : ""}>{c.text}</span>
            </label>
          </li>
        ))}
      </ul>
      <section className="card space-y-2">
        <h3 className="h2">Add a check</h3>
        <div className="flex gap-2">
          <input className="input" value={text} placeholder="e.g. Book ferry ticket" onChange={(e) => setText(e.target.value)} />
          <button type="button" className="btn" disabled={!text.trim()} onClick={() => start(async () => { await addCheck(tripId, text, remember); setText(""); })}>Add</button>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="accent-sea" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Also add it to future trips with the same type of travel
        </label>
      </section>
    </>
  );
}
