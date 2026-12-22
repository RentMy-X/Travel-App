"use client";

import { useEffect, useState } from "react";

/** A friendly yes/no box in the app's own style, used instead of the browser's "… says" pop-up. */
export type ConfirmOptions = {
  title?: string; // heading, e.g. the trip's name
  sub?: string; // small line under the heading, e.g. dates
  question: string; // "Delete this trip?"
  note?: string; // "This can't be undone."
  yes?: string;
  no?: string;
  danger?: boolean; // red Yes button
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };
let show: ((p: Pending) => void) | null = null;

/** Ask the rider; resolves true for Yes. Falls back to the browser's box if the host isn't mounted. */
export function askConfirm(o: ConfirmOptions): Promise<boolean> {
  if (!show) return Promise.resolve(window.confirm([o.title, o.question, o.note].filter(Boolean).join("\n\n")));
  return new Promise((resolve) => show!({ ...o, resolve }));
}

/** Mounted once in the layout. */
export function ConfirmHost() {
  const [p, setP] = useState<Pending | null>(null);
  useEffect(() => {
    show = setP;
    return () => { show = null; };
  }, []);
  useEffect(() => {
    if (!p) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { p.resolve(false); setP(null); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p]);
  if (!p) return null;
  const done = (ok: boolean) => { p.resolve(ok); setP(null); };
  return (
    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/40 p-6" onClick={() => done(false)}>
      <div role="dialog" aria-modal="true" className="w-full max-w-sm space-y-3 rounded-2xl border-t-4 border-sea bg-paper p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}>
        {p.title && (
          <div>
            <p className="text-lg font-semibold break-words">{p.title}</p>
            {p.sub && <p className="muted text-sm">{p.sub}</p>}
          </div>
        )}
        <p className="font-medium">{p.question}</p>
        {p.note && <p className="muted text-sm">{p.note}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-ghost" onClick={() => done(false)} autoFocus>{p.no ?? "No"}</button>
          <button type="button" className={p.danger ? "btn bg-alert hover:bg-alert" : "btn"} onClick={() => done(true)}>{p.yes ?? "Yes"}</button>
        </div>
      </div>
    </div>
  );
}
