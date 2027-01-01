"use client";

import Link from "next/link";
import { useState } from "react";
import type { Where } from "@/lib/country";
import type { WhereLive as Both } from "@/lib/signups";
import Icon from "./Icon";

const riders = (n: number) => `${n} ${n === 1 ? "rider" : "riders"}`, visitsOf = (n: number) => `${n} ${n === 1 ? "visit" : "visits"}`;
const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}` : names[0]);

/** A continent: how many riders or visits, which part of all, a bar, and what is under it. */
function Part({ name, n, pct, total, say = riders, more, children }: { name: string; n: number; pct: string; total: number; say?: (n: number) => string; more?: boolean; children?: React.ReactNode }) {
  return (
    <div className="border-t border-line py-3">
      <div className="flex items-center gap-2.5">
        <h2 className="flex-1 text-[17px] font-semibold">{name}</h2>
        <span className="text-muted">{say(n)}</span><b className="w-11 text-right">{pct}</b>
        {more && <Icon name="next" size={18} className="text-[#8a8d90]" />}
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded bg-[#f1f2f3]" aria-hidden><div className="h-full rounded-r bg-sea" style={{ width: `${(n / total) * 100}%` }} /></div>
      {children}
    </div>
  );
}

export default function WhereLive({ joined, signedUp, visits, since, fix }: Both & { visits: Where | null; since: string | null; fix: { joined: string | null; signedUp: string | null } }) {
  const [tab, setTab] = useState<"joined" | "signedUp" | "visits">("joined");
  const seen = tab === "visits", w = tab === "visits" ? visits! : tab === "joined" ? joined : signedUp, to = tab === "visits" ? null : fix[tab], say = seen ? visitsOf : riders;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {([["joined", "Joined"], ["signedUp", "Signed up"], ["visits", "Page visits"]] as const).filter(([k]) => k !== "visits" || visits).map(([k, label]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`chip ${tab === k ? "chip-on" : ""}`}>{label}</button>
        ))}
      </div>
      <p className="flex items-baseline gap-2"><b className="text-[34px] leading-tight">{w.total}</b><span className="text-[15px] text-muted">{seen ? `${w.total === 1 ? "visit" : "visits"} to the sign-up page${since ? ` since ${since}` : ""}` : tab === "joined" ? `${w.total === 1 ? "rider" : "riders"} joined` : `${w.total === 1 ? "person" : "people"} signed up`}</span></p>
      <div className="!mt-1">
        {w.groups.map((g) => (
          <Part key={g.name} {...g} total={w.total} say={say}>
            <dl>{g.countries.map((c) => <div key={c.name} className="flex justify-between gap-3 pt-2"><dt className="text-muted">{c.name}</dt><dd className="tabular-nums">{c.n}</dd></div>)}</dl>
          </Part>
        ))}
        {w.unknown && (to
          ? <Link href={to} className="block"><Part name="Not known" {...w.unknown} total={w.total} more><p className="pt-2 text-muted">Tap to choose the country</p></Part></Link>
          : <Part name="Not known" {...w.unknown} total={w.total} say={say} />)}
        {w.total > 0 && w.none.length > 0 && <p className="border-t border-line pt-3 text-[15px] leading-snug text-muted">Nobody yet in {list(w.none)}.</p>}
      </div>
    </>
  );
}
