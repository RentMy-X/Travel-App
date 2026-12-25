"use client";

import { useEffect, useState } from "react";
import Icon from "./Icon";

/** Headwind warning for one riding day (only shows something for days in the next few days with strong wind from the front). */
export default function HeadWind({ legId, sig, tag = false }: { legId: number; sig: string; tag?: boolean }) {
  const [w, setW] = useState<{ warnings?: string[]; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/legs/${legId}/wind`).then((r) => r.json()).then((j) => live && j.due && setW(j)).catch(() => {});
    return () => { live = false; };
  }, [legId, sig]);
  if (!w?.warnings?.length) return null;
  if (tag) return <span className="tag">Strong headwind</span>;
  return (
    <div className="flex items-start gap-3 rounded-[14px] bg-sun-light px-3.5 py-3 leading-snug">
      <Icon name="wind" size={24} />
      <div>{w.warnings.map((t, i) => <p key={i}>{t}</p>)}</div>
    </div>
  );
}
