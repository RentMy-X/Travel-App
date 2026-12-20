"use client";

import { useState } from "react";
import { Barlow, Barlow_Condensed } from "next/font/google";

// Design sample only: the Fuel tab in the proposed rugged style, with sample data. Nothing here is saved.
const body = Barlow({ subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const head = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700", "800"] });

const PALETTES = [
  { id: "trail", name: "Trail", a1: "#D9480F", a2: "#3F5A2A", on1: "#fff" },
  { id: "desert", name: "Desert", a1: "#B8541C", a2: "#24475E", on1: "#fff" },
  { id: "hivis", name: "Hi-vis", a1: "#F2B200", a2: "#1F5134", on1: "#1B1D1F" },
  { id: "rally", name: "Rally", a1: "#C81E2B", a2: "#1D3F6E", on1: "#fff" },
] as const;

const INK = "#1B1D1F";
const MUTED = "#6B7075";
const LINE = "#E4E6E8";

const Icon = {
  trips: (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" /><path d="M9 4v14M15 6v14" />
    </svg>
  ),
  plan: (
    <svg viewBox="0 0 24 24" className="size-8" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </svg>
  ),
  fuel: (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3" /><path d="M7 7h4" />
    </svg>
  ),
  flag: (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 22V4M4 4h13l-2 4 2 4H4" />
    </svg>
  ),
  bed: (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 18V6M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5" /><circle cx="7" cy="11" r="2" />
    </svg>
  ),
  alert: (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3 2 21h20L12 3z" /><path d="M12 10v5M12 18h.01" />
    </svg>
  ),
  pin: (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" />
    </svg>
  ),
};

export default function Preview() {
  const [p, setP] = useState<(typeof PALETTES)[number]>(PALETTES[0]);
  const vars = { "--a1": p.a1, "--a2": p.a2, "--on1": p.on1, "--t1": p.id === "hivis" ? "#9A6B00" : p.a1, color: INK } as React.CSSProperties;
  const H = head.className;

  return (
    <div className={`${body.className} min-h-dvh bg-white pb-28`} style={vars}>
      {/* Colour switcher (sample only) */}
      <div className="sticky top-0 z-30 border-b bg-white px-4 py-2" style={{ borderColor: LINE }}>
        <p className="text-xs" style={{ color: MUTED }}>Design sample. Pick a colour scheme:</p>
        <div className="mt-1 flex gap-2 overflow-x-auto">
          {PALETTES.map((x) => (
            <button key={x.id} type="button" onClick={() => setP(x)}
              className="flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold"
              style={{ borderColor: p.id === x.id ? INK : LINE }}>
              <span className="size-4 rounded-full" style={{ background: x.a1 }} />
              <span className="size-4 rounded-full" style={{ background: x.a2 }} />
              {x.name}
            </button>
          ))}
        </div>
      </div>

      {/* Header */}
      <header className="px-4 pb-2 pt-4">
        <p className={`${H} text-xs font-bold uppercase tracking-[0.2em]`} style={{ color: "var(--t1)" }}>Leisure · 7 days · Motorcycle</p>
        <h1 className={`${H} text-3xl font-extrabold uppercase leading-none tracking-wide`}>Nieuwoudtville · Hogsback · Clarens</h1>
        <p className="mt-1 text-sm" style={{ color: MUTED }}>Sun 27 Dec – Sat 2 Jan · 2,890 km</p>
      </header>

      {/* Tabs */}
      <nav className="sticky top-[62px] z-20 bg-white px-4 py-2">
        <div className="flex gap-1 overflow-x-auto rounded-xl p-1" style={{ background: "#F2F3F4" }}>
          {["Overview", "Pack", "Fuel", "Before you go", "Review"].map((t) => (
            <span key={t} className={`${H} whitespace-nowrap rounded-lg px-3 py-1.5 text-base font-bold uppercase tracking-wide`}
              style={t === "Fuel" ? { background: "var(--a2)", color: "white" } : { color: MUTED }}>{t}</span>
          ))}
        </div>
      </nav>

      <main className="space-y-4 px-4 pt-2">
        {/* Attention box */}
        <section className="rounded-2xl border-2 p-4" style={{ borderColor: "var(--a1)" }}>
          <div className="flex items-center gap-2" style={{ color: "var(--t1)" }}>
            {Icon.alert}
            <h2 className={`${H} text-xl font-extrabold uppercase tracking-wide`}>Days that need attention</h2>
          </div>
          <ul className="mt-2 divide-y text-[15px]" style={{ borderColor: LINE }}>
            {[
              ["Day 3", "Tue 29 Dec", "Long day", "692 km · 92 over", "var(--t1)"],
              ["Day 2", "Mon 28 Dec", "Short day", "187 km", "var(--a2)"],
              ["Day 7", "Sat 2 Jan", "Unplanned day", "no fuel plan yet", MUTED],
            ].map(([d, date, kind, info, c]) => (
              <li key={d} className="flex items-center justify-between gap-2 py-2" style={{ borderColor: LINE }}>
                <span><span className="font-bold underline underline-offset-2">{d}</span> <span style={{ color: MUTED }}>{date}</span></span>
                <span className="text-right text-sm"><b style={{ color: c }}>{kind}</b><span className="block" style={{ color: MUTED }}>{info}</span></span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs" style={{ color: MUTED }}>Daily limit 600 km · short is under 300 km</p>
        </section>

        {/* Day card */}
        <section className="overflow-hidden rounded-2xl border" style={{ borderColor: LINE }}>
          <div className="flex items-stretch">
            <div className="flex w-16 shrink-0 flex-col items-center justify-center text-white" style={{ background: "var(--a2)" }}>
              <span className={`${H} text-xs font-bold uppercase tracking-widest opacity-80`}>Day</span>
              <span className={`${H} text-4xl font-extrabold leading-none`}>3</span>
            </div>
            <div className="min-w-0 flex-1 p-3">
              <p className="text-sm" style={{ color: MUTED }}>Tue 29 Dec</p>
              <p className={`${H} text-2xl font-bold uppercase leading-tight tracking-wide`}>Kathu → Nieuwoudtville</p>
              <div className="mt-1 flex flex-wrap gap-1.5 text-xs font-bold uppercase tracking-wide">
                <span className="rounded px-2 py-0.5" style={{ background: "var(--a1)", color: "var(--on1)" }}>692 km · long day</span>
                <span className="rounded border px-2 py-0.5" style={{ borderColor: LINE, color: MUTED }}>CFMoto 250 Dual</span>
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t p-3" style={{ borderColor: LINE }}>
            <div className="rounded-xl p-3 text-sm" style={{ background: "color-mix(in srgb, var(--a1) 9%, white)" }}>
              <p className="font-bold" style={{ color: "var(--t1)" }}>92 km over your 600 km limit</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {["Add an overnight stop", "Accept for this day", "Change the limit"].map((b, i) => (
                  <span key={b} className="rounded-lg px-3 py-2 text-sm font-semibold"
                    style={i === 0 ? { background: "var(--a1)", color: "var(--on1)" } : { border: `1px solid ${LINE}`, background: "white" }}>{b}</span>
                ))}
              </div>
            </div>

            {/* Fuel list as a route line */}
            <ol className="relative ml-2 border-l-2 pl-5" style={{ borderColor: "var(--a2)" }}>
              {[
                { km: 0, t: "Start full at Kathu", sub: "", icon: Icon.flag },
                { km: 51, t: "Olifantshoek", sub: "51 km since last fill-up", icon: Icon.fuel },
                { km: 217, t: "Upington", sub: "166 km since last fill-up", icon: Icon.fuel },
                { km: 330, t: "Kenhardt", sub: "113 km since last fill-up", icon: Icon.fuel },
                { km: 528, t: "near Brandvlei (6 km)", sub: "198 km since last fill-up", icon: Icon.fuel },
                { km: 692, t: "Arrive and refuel at Nieuwoudtville", sub: "164 km on this tank", icon: Icon.bed },
              ].map((s) => (
                <li key={s.km} className="relative flex items-center gap-3 py-2">
                  <span className="absolute -left-[33px] flex size-6 items-center justify-center rounded-full bg-white" style={{ color: "var(--a2)" }}>{s.icon}</span>
                  <span className={`${H} w-14 shrink-0 text-xl font-extrabold`}>{s.km}<span className="text-xs font-bold"> km</span></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{s.t}</span>
                    {s.sub && <span className="block text-xs" style={{ color: MUTED }}>{s.sub}</span>}
                  </span>
                  {s.km > 0 && s.km < 692 && (
                    <span className="flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold" style={{ borderColor: LINE }}>{Icon.pin}Map</span>
                  )}
                </li>
              ))}
            </ol>

            <div className="flex flex-wrap gap-2 border-t pt-3 text-sm" style={{ borderColor: LINE }}>
              <span className="rounded-lg px-4 py-2 font-semibold text-white" style={{ background: "var(--a2)" }}>Re-plan</span>
              {["Via points", "Change end", "Make rest day"].map((b) => (
                <span key={b} className="rounded-lg border px-3 py-2 font-medium" style={{ borderColor: LINE }}>{b}</span>
              ))}
            </div>
          </div>
        </section>

        {/* Rest day */}
        <section className="flex items-center gap-3 rounded-2xl border border-dashed p-3" style={{ borderColor: LINE }}>
          <div className="flex w-12 shrink-0 flex-col items-center" style={{ color: "var(--a2)" }}>
            <span className={`${H} text-xs font-bold uppercase`}>Day</span>
            <span className={`${H} text-3xl font-extrabold leading-none`}>5</span>
          </div>
          <div className="text-sm">
            <p className="font-semibold">Thu 31 Dec · Rest day in Hogsback</p>
            <p className="underline" style={{ color: "var(--a2)" }}>No, I want to travel to a next stop today</p>
          </div>
        </section>
      </main>

      {/* Bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-white pb-[env(safe-area-inset-bottom)]" style={{ borderColor: LINE }}>
        <div className="mx-auto flex max-w-xl items-end justify-around px-6">
          <span className="flex flex-col items-center gap-0.5 py-2" style={{ color: "var(--a2)" }}>
            {Icon.trips}<span className={`${H} text-sm font-bold uppercase tracking-wide`}>My Trips</span>
          </span>
          <span className="-mt-7 flex flex-col items-center gap-1 pb-2">
            <span className="flex size-[68px] items-center justify-center rounded-full shadow-lg ring-4 ring-white" style={{ background: "var(--a1)", color: "var(--on1)" }}>{Icon.plan}</span>
            <span className={`${H} text-base font-extrabold uppercase tracking-wide`} style={{ color: "var(--t1)" }}>Plan a Trip</span>
          </span>
          <span className="flex flex-col items-center gap-0.5 py-2" style={{ color: MUTED }}>
            {Icon.settings}<span className={`${H} text-sm font-bold uppercase tracking-wide`}>Settings</span>
          </span>
        </div>
      </nav>
    </div>
  );
}
