"use client";

import { useState } from "react";
import { ticksFor, type ActiveStats, type Slot } from "@/lib/active";

const W = 350, PLOT = 308, TOP = 8, BASE = 112;

/** One graph: bars, or a line. Tapping a day (or month) picks it; the numbers above the graphs are then of that day. */
function Graph({ slots, value, ticks, unit = "", line, picked, onPick, label }: { slots: Slot[]; value: (s: Slot) => number | null; ticks: number[]; unit?: string; line?: boolean; picked: number; onPick: (i: number) => void; label: string }) {
  const max = ticks[ticks.length - 1], band = PLOT / slots.length, x = (i: number) => band * (i + 0.5), y = (v: number) => TOP + (BASE - TOP) * (1 - v / max);
  const every = slots.length > 12 ? 7 : 2, last = slots.length - 1, points = slots.flatMap((s, i) => { const v = value(s); return v == null ? [] : [{ i, v }]; });
  const wide = Math.min(20, band - 2.3), at = points.find((p) => p.i === picked);
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), i = Math.floor((((e.clientX - box.left) / box.width) * W) / band);
    const near = points.reduce<number | null>((b, p) => (b == null || Math.abs(p.i - i) < Math.abs(b - i) ? p.i : b), null);
    if (near != null) onPick(near);
  };
  return (
    <svg viewBox={`0 0 ${W} 136`} className="mt-1 block w-full cursor-pointer" role="img" aria-label={label} onPointerUp={pick}>
      {ticks.map((t) => <g key={t}><line x1={0} x2={PLOT} y1={y(t)} y2={y(t)} stroke={t ? "#e5e5e5" : "#8a8d90"} /><text x={W} y={y(t) + 4.5} textAnchor="end" className="fill-muted text-[13px] font-medium tabular-nums">{t.toLocaleString("en-US")}{unit}</text></g>)}
      {slots.map((s, i) => (last - i) % every === 0 && <text key={s.key} x={i === last ? PLOT : x(i)} y={131} textAnchor={i === last ? "end" : "middle"} className="fill-muted text-[13px] font-medium">{s.tick}</text>)}
      {line ? (
        <>
          <polyline points={points.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")} fill="none" stroke="var(--color-sea)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          {at && <circle cx={x(at.i)} cy={y(at.v)} r={5} fill="var(--color-sea)" stroke="#fff" strokeWidth={2} />}
        </>
      ) : points.map(({ i, v }) => {
        const h = BASE - y(v), r = Math.min(3, h);
        return v > 0 && <path key={i} d={`M${x(i) - wide / 2} ${BASE}v${r - h}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} fill="var(--color-sea)" opacity={picked === last || picked === i ? 1 : 0.4} />;
      })}
    </svg>
  );
}

export default function ActiveGraphs({ days, months, today }: ActiveStats) {
  const [byMonth, setByMonth] = useState(false), slots = byMonth ? months : days;
  const [picked, setPicked] = useState<number | null>(null), i = picked ?? slots.length - 1, s = slots[i];
  const show = (m: boolean) => { setByMonth(m); setPicked(null); };
  const pct = s.pct == null ? "–" : `${s.pct}%`, unit = byMonth ? "month" : "day";
  const graph = { slots, picked: i, onPick: setPicked };
  return (
    <>
      <div className="mb-3 flex gap-2">
        {([[false, "Last 30 days"], [true, "Last 12 months"]] as const).map(([m, text]) => <button key={text} type="button" aria-pressed={byMonth === m} className={`chip ${byMonth === m ? "chip-on" : ""}`} onClick={() => show(m)}>{text}</button>)}
      </div>
      <section aria-live="polite">
        <h2 className="text-[17px] font-semibold">Active {s.title}</h2>
        <p className="flex items-baseline gap-2"><b className="text-[34px] leading-tight">{s.active ?? "–"}</b><span className="text-[15px] text-muted">of {s.riders ?? 0} {s.riders === 1 ? "rider" : "riders"}{byMonth && ", on average"}</span></p>
        <Graph {...graph} value={(x) => x.active} ticks={ticksFor(Math.max(...slots.map((x) => x.active ?? 0)))} label={`Active riders per ${unit}`} />
      </section>
      <section className="!mt-3">
        <h2 className="text-[17px] font-semibold">Active out of all riders</h2>
        <p className="flex items-baseline gap-2"><b className="text-[34px] leading-tight">{pct}</b><span className="text-[15px] text-muted">{s.title}</span></p>
        <Graph {...graph} line value={(x) => x.pct} ticks={[0, 50, 100]} unit="%" label={`Percentage of all riders active per ${unit}`} />
      </section>
      <p className="!mt-3 text-[15px] leading-snug text-muted">Today so far: {today} {today === 1 ? "rider" : "riders"}. Tap a {unit} to see its numbers. Admins aren&apos;t counted.</p>
      <table className="sr-only"><caption>Active riders per {unit}</caption><tbody>{slots.map((x) => x.active != null && <tr key={x.key}><th scope="row">{x.key}</th><td>{x.active} of {x.riders}</td><td>{x.pct == null ? "–" : `${x.pct}%`}</td></tr>)}</tbody></table>
    </>
  );
}
