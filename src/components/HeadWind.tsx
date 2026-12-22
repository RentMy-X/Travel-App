"use client";

import { useEffect, useState } from "react";

/** Headwind warning for one riding day (only shows something for days in the next few days with strong wind from the front). */
export default function HeadWind({ legId, sig }: { legId: number; sig: string }) {
  const [w, setW] = useState<{ warnings?: string[]; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/legs/${legId}/wind`).then((r) => r.json()).then((j) => live && j.due && setW(j)).catch(() => {});
    return () => { live = false; };
  }, [legId, sig]);
  if (!w?.warnings?.length) return null;
  return (
    <div className="rounded-lg border border-sun bg-sun-light px-3 py-2 text-sm">
      {w.warnings.map((t, i) => <p key={i}>💨 {t}</p>)}
    </div>
  );
}
