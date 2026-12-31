"use client";

import { useState } from "react";
import { useWork } from "@/lib/useWork";
import { dayNotes, type NotesOf } from "./dayNotesList";
import Icon from "./Icon";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";

/** What is already settled or good to know about this day: one short line each, with a way to change a choice. */
export default function DayNotes(of: NotesOf) {
  const u = useUnits();
  const [pending, start] = useWork();
  const [doing, setDoing] = useState("");
  const [error, setError] = useState<string | null>(null);
  const run = (what: string, fn: () => Promise<{ error?: string } | void>) => {
    setDoing(what); setError(null);
    start(async () => { try { const r = await fn(); if (r?.error) setError(r.error); } catch { setError("That didn't go through. Reload the page and try again."); } });
  };
  const change = (what: string, text: string, fn: () => Promise<{ error?: string } | void>) => (
    <button type="button" className="lnk" disabled={pending} onClick={() => run(what, fn)}>{pending && doing === what ? <Busy>Saving…</Busy> : text}</button>
  );
  const notes = dayNotes(of, u, { pending, doing, run, change });
  if (!notes.length) return null;

  return (
    <ul className="space-y-2">
      {notes.map((n) => (
        <li key={n.key} className={`flex gap-3 rounded-[14px] px-3.5 py-3 leading-snug ${n.warn ? "bg-sun-light" : "bg-[#f4f4f3]"}`}>
          <Icon name={n.icon} />
          <div className="min-w-0 flex-1">{n.text}{n.action && <div className="-mb-2 flex flex-wrap gap-x-5">{n.action}</div>}</div>
        </li>
      ))}
      {error && <li className="font-semibold text-alert">{error}</li>}
    </ul>
  );
}
