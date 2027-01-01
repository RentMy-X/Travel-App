"use client";

import { useState } from "react";
import { OPENS_ON, ticksFor, type Period, type Slot } from "@/lib/active";

const W = 350, PLOT = 308, TOP = 8, BASE = 104;

/** One graph: bars, or a line. Tapping a day (or month) picks it; the numbers above the graphs are then of that day. */
function Graph({ slots, value, ticks, unit = "", line, picked, onPick, label }: { slots: Slot[]; value: (s: Slot) => number | null; ticks: number[]; unit?: string; line?: boolean; picked: number | null; onPick: (i: number) => void; label: string }) {
  const max = ticks[ticks.length - 1], band = PLOT / slots.length, x = (i: number) => band * (i + 0.5), y = (v: number) => TOP + (BASE - TOP) * (1 - v / max);
  const every = slots.length > 12 ? 7 : 2, last = slots.length - 1, points = slots.flatMap((s, i) => { const v = value(s); return v == null ? [] : [{ i, v }]; });
  const wide = Math.min(24, band - 2.3), at = points.length === 1 ? points[0] : points.find((p) => p.i === picked); // a single point has no line to show it
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect(), i = Math.floor((((e.clientX - box.left) / box.width) * W) / band);
    const near = points.reduce<number | null>((b, p) => (b == null || Math.abs(p.i - i) < Math.abs(b - i) ? p.i : b), null);
    if (near != null) onPick(near);
  };
  return (
    <svg viewBox={`0 0 ${W} 128`} className="mt-1 block w-full cursor-pointer" role="img" aria-label={label} onPointerUp={pick}>
      {ticks.map((t) => <g key={t}><line x1={0} x2={PLOT} y1={y(t)} y2={y(t)} stroke={t ? "#e5e5e5" : "#8a8d90"} /><text x={W} y={y(t) + 4.5} textAnchor="end" className="fill-muted text-[13px] font-medium tabular-nums">{t.toLocaleString("en-US")}{unit}</text></g>)}
      {slots.map((s, i) => (last - i) % every === 0 && <text key={s.key} x={i === last ? PLOT : band < 12 && i < 2 ? 0 : x(i)} y={123} textAnchor={i === last ? "end" : band < 12 && i < 2 ? "start" : "middle"} className="fill-muted text-[13px] font-medium">{s.tick}</text>)}
      {line ? (
        <>
          <polyline points={points.map((p) => `${x(p.i)},${y(p.v)}`).join(" ")} fill="none" stroke="var(--color-sea)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          {at && <circle cx={x(at.i)} cy={y(at.v)} r={5} fill="var(--color-sea)" stroke="#fff" strokeWidth={2} />}
        </>
      ) : points.map(({ i, v }) => {
        const h = BASE - y(v), r = Math.min(3, h);
        return v > 0 && <path key={i} d={`M${x(i) - wide / 2} ${BASE}v${r - h}q0 ${-r} ${r} ${-r}h${wide - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} fill="var(--color-sea)" opacity={picked == null || picked === last || picked === i ? 1 : 0.4} />;
      })}
    </svg>
  );
}

/** Riders on the day they joined are left out until the button adds them, and the period is chosen from a list (Jesse, Dec 31). */
export default function ActiveGraphs({ without, all }: { without: Period[]; all: Period[] }) {
  const [firstDay, setFirstDay] = useState(false), [period, setPeriod] = useState(OPENS_ON), { slots, average, name } = (firstDay ? all : without)[period];
  // Nothing picked: the average of the period, or the one day that was chosen.
  const [picked, setPicked] = useState<number | null>(null), i = picked ?? (average ? null : slots.length - 1), s = i == null ? average! : slots[i];
  const unit = slots.length === 12 ? "month" : "day";
  const graph = { slots, picked: i, onPick: (n: number) => setPicked(n === picked ? null : n) };
  return (
    <>
      <div className="mb-3 flex gap-2">
        <select className="input min-w-0 flex-1 !py-2" aria-label="Period" value={period} onChange={(e) => { setPeriod(+e.target.value); setPicked(null); }}>{all.map((p, n) => <option key={p.name} value={n}>{p.name}</option>)}</select>
        <button type="button" aria-pressed={firstDay} className={`chip shrink-0 !px-3 ${firstDay ? "chip-on" : ""}`} onClick={() => setFirstDay(!firstDay)}>Add first-time users</button>
      </div>
      <section aria-live="polite">
        <h2 className="text-[17px] font-semibold">Active {s.title}</h2>
        <p className="flex items-baseline gap-2"><b className="text-[34px] leading-tight">{s.active ?? "–"}</b><span className="text-[15px] text-muted">of {s.riders ?? 0} {s.riders === 1 ? "rider" : "riders"}{s.fresh > 0 && `, ${s.fresh} first-time left out`}</span></p>
        <Graph {...graph} value={(x) => x.active} ticks={ticksFor(Math.max(...slots.map((x) => x.active ?? 0)))} label={`Active riders per ${unit}, ${name}`} />
      </section>
      <section className="!mt-3">
        <h2 className="text-[17px] font-semibold">Active out of all riders</h2>
        <p className="flex items-baseline gap-2"><b className="text-[34px] leading-tight">{s.pct == null ? "–" : `${s.pct}%`}</b><span className="text-[15px] text-muted">{s.title}</span></p>
        <Graph {...graph} line value={(x) => x.pct} ticks={[0, 50, 100]} unit="%" label={`Percentage of all riders active per ${unit}, ${name}`} />
      </section>
      <p className="!mt-3 text-[15px] leading-snug text-muted">First-time users joined that day. Tap a {unit} to see its numbers. Admins aren&apos;t counted.</p>
      <table className="sr-only"><caption>Active riders per {unit}</caption><tbody>{slots.map((x) => x.active != null && <tr key={x.key}><th scope="row">{x.key}</th><td>{x.active} of {x.riders}</td><td>{x.pct == null ? "–" : `${x.pct}%`}</td></tr>)}</tbody></table>
    </>
  );
}
