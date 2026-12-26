"use client";

import { useEffect, useState } from "react";
import type { Progress } from "@/lib/progress";
import { Busy } from "./Spinner";

/** How far the app is, from steps that are really done. Without a share (`pct` null) there is only the spinner. */
export default function ProgressBar({ pct, children }: { pct: number | null; children: React.ReactNode }) {
  if (pct == null) return <p className="muted text-sm"><Busy>{children}</Busy></p>;
  const n = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <div role="progressbar" aria-label="Progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={n} className="h-2.5 flex-1 overflow-hidden rounded-full bg-[#f3dccb]">
          <div className="h-full rounded-full bg-sea transition-[width] duration-500" style={{ width: `${n}%` }} />
        </div>
        <span className="w-11 text-right font-bold tabular-nums">{n}%</span>
      </div>
      <p className="muted text-sm"><Busy>{children}</Busy></p>
    </div>
  );
}

const SLOW_MS = 60_000;

/** Progress of choosing towns: the share of the road that has its nights. It says so when one town takes unusually long. */
export function TownsProgress({ p }: { p: Progress | null }) {
  const at = `${p?.total}:${p?.km}`;
  const [slow, setSlow] = useState<string | null>(null);
  useEffect(() => { const t = setTimeout(() => setSlow(at), SLOW_MS); return () => clearTimeout(t); }, [at]);
  return (
    <div className="space-y-2">
      <TownsBar p={p} />
      {slow === at && <p className="text-sm">This part takes longer than usual, because the map service is slow. The app goes on trying, and keeps the towns it has found.</p>}
    </div>
  );
}

function TownsBar({ p }: { p: Progress | null }) {
  if (!p?.total) return <ProgressBar pct={null}>Looking up the road…</ProgressBar>;
  return (
    <ProgressBar pct={(100 * (p.km ?? 0)) / p.total}>
      {!p.nights ? "Looking for the first town…" : `${p.nights} night${p.nights === 1 ? "" : "s"} chosen, the last one in ${p.last}`}
    </ProgressBar>
  );
}
