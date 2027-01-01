"use client";

import { useEffect, useState } from "react";
import Icon from "./Icon";
import Spinner, { Busy } from "./Spinner";

/** Wind warning for one riding day (only shows something for days in the next few days with strong wind from the front or the side). */
export default function HeadWind({ legId, sig, tag = false }: { legId: number; sig: string; tag?: boolean }) {
  const [w, setW] = useState<{ warnings?: string[]; tag?: string; error?: string } | null>(null);
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let live = true;
    setBusy(true);
    fetch(`/api/legs/${legId}/wind`).then((r) => r.json()).then((j) => live && j.due && setW(j)).catch(() => {}).finally(() => live && setBusy(false));
    return () => { live = false; };
  }, [legId, sig]);
  if (busy && !w) return tag ? <span role="status" aria-label="Checking the wind" className="text-muted"><Spinner className="!size-3.5" /></span> : <p role="status" className="muted"><Busy>Checking the wind…</Busy></p>;
  if (!w?.warnings?.length) return null;
  if (tag) return <span className="tag">{w.tag}</span>;
  return (
    <div className="flex items-start gap-3 rounded-[14px] bg-sun-light px-3.5 py-3 leading-snug">
      <Icon name="wind" size={24} />
      <div>{w.warnings.map((t, i) => <p key={i}>{t}</p>)}</div>
    </div>
  );
}
