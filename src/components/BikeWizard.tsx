"use client";

import { useState } from "react";
import { saveFirstBike } from "@/app/accountActions";
import { type UnitChoice, unitsFor } from "@/lib/units";
import { useWork } from "@/lib/useWork";
import BikeIcon, { BIKE_COLORS } from "./BikeIcon";
import { Field, Problem } from "./Fields";
import { ScreenHead } from "./Screen";
import { Busy } from "./Spinner";
import { useUnits } from "./UnitsProvider";

const KINDS = [["adventure", "Adventure"], ["offroad", "Off-road"], ["superbike", "Superbike"], ["classic", "Classic"]] as const;
const DAYS = [["Take it easy", "Time for stops and photos", 300, 200], ["A normal day", "Most riders on tar roads", 400, 250], ["Long days", "You are used to many hours riding", 500, 300]] as const;
/** The numbers the buttons go up and down in, and how far they go, in the rider's own units. */
const SIZES = { km: { tank: 10, day: 10, max: [80, 900], refuel: 50, days: [100, 900] }, mi: { tank: 5, day: 10, max: [50, 560], refuel: 30, days: [60, 560] } } as const;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function Stepper({ what, value, by, unit, onChange }: { what: string; value: number; by: number; unit: string; onChange: (n: number) => void }) {
  const b = "size-14 shrink-0 rounded-[14px] border border-[#b9bcbe] text-[26px] leading-none font-semibold active:bg-sand";
  return (
    <div role="group" aria-label={what} className="flex items-center gap-3">
      <button type="button" aria-label="Less" className={b} onClick={() => onChange(value - by)}>−</button>
      <output className="flex-1 text-center text-[34px] leading-tight font-bold">{value} {unit}</output>
      <button type="button" aria-label="More" className={b} onClick={() => onChange(value + by)}>+</button>
    </div>
  );
}

/** A new rider's first bike in three steps. */
export default function BikeWizard() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(""), [icon, setIcon] = useState("adventure"), [color, setColor] = useState("orange");
  const { choice } = useUnits(), [dist, setDist] = useState(choice.dist), size = SIZES[dist], u = unitsFor({ ...choice, dist });
  // All in the units chosen here, so that the numbers stay round; they become km when the bike is saved.
  const [max, setMaxIn] = useState(300), [shift, setShift] = useState(0), [day, setDayIn] = useState(400);
  const inUnits = (d: UnitChoice["dist"]) => {
    if (d === dist) return;
    const to = unitsFor({ ...choice, dist: d }), s = SIZES[d], of = (n: number) => to.n(u.toKm(n));
    // The tank down, never up: that distance must be sure.
    setMaxIn(clamp(Math.floor(of(max) / s.tank) * s.tank, s.max[0], s.max[1])); setDayIn(clamp(Math.round(of(day) / s.day) * s.day, s.days[0], s.days[1])); setShift(0); setLitres(""); setPerLitre(""); setDist(d);
  };
  const [litres, setLitres] = useState(""), [perLitre, setPerLitre] = useState("");
  const [help, setHelp] = useState(false); // the tank worked out from its size
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  // Fuel is planned at 80% of the tank, unless the rider wants it sooner or later.
  const fuelAt = (o: number) => clamp(Math.round((max * 0.8) / size.tank) * size.tank + o, size.refuel, max);
  const refuel = fuelAt(shift);
  const setMax = (n: number) => { setMaxIn(clamp(n, size.max[0], size.max[1])); setShift(0); };
  const tank = (l: string, k: string) => {
    setLitres(l); setPerLitre(k);
    const n = Math.floor((Number(l.replace(",", ".")) * Number(k.replace(",", "."))) / size.tank) * size.tank; // down: the distance must be sure
    if (n >= size.max[0] && n <= size.max[1]) setMax(n);
  };
  const go = (n: number) => { setError(null); setStep(n); window.scrollTo(0, 0); };
  const next = () => {
    if (step === 0 && !name.trim()) { setError("Type what you ride first."); return; }
    if (step < 2) { go(step + 1); return; }
    work(async () => {
      const r = await saveFirstBike({ name, icon, color, max: u.toKm(max), refuel: u.toKm(refuel), day: u.toKm(day), dist });
      if (r.error) setError(r.error);
    });
  };
  return (
    <div className="-mb-28 flex min-h-dvh flex-col">
      <ScreenHead title={["Add your bike", "How far on a full tank?", "How far in one day?"][step]} sub={step ? name.trim() : "You can add more bikes later, in My Settings."} onBack={step ? () => go(step - 1) : undefined} />
      <div role="img" aria-label={`Step ${step + 1} of 3`} className="mx-auto flex w-full max-w-xl gap-1.5 px-5 pt-1 pb-3">
        {[0, 1, 2].map((k) => <span key={k} className={`h-1.5 flex-1 rounded-full ${k <= step ? "bg-sea" : "bg-line"}`} />)}
      </div>
      <form className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-5 pt-1.5 pb-[calc(24px+env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); next(); }}>
        {step === 0 && (
          <>
            <Field label="What do you ride?" placeholder="For example, Honda CB500X" value={name} maxLength={80} autoComplete="off" onChange={(e) => { setName(e.target.value); setError(null); }} />
            <fieldset>
              <legend className="h2 mb-2">What does it look like?</legend>
              <div className="grid grid-cols-2 gap-2.5">
                {KINDS.map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={icon === k} onClick={() => setIcon(k)} className={`flex min-h-[84px] flex-col items-center justify-center gap-1.5 rounded-[14px] text-[15px] font-semibold ${icon === k ? "border-2 border-sea bg-sand" : "border border-line"}`}>
                    <BikeIcon kind={k} color={color} className="h-[35px] w-14" />{l}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="h2 mb-1.5">Colour</legend>
              <div className="grid grid-cols-[repeat(4,44px)] gap-x-3.5 gap-y-1.5">
                {Object.entries(BIKE_COLORS).map(([c, { label, hex }]) => (
                  <button key={c} type="button" aria-label={label} aria-pressed={color === c} onClick={() => setColor(c)} className={`size-11 rounded-full border-2 p-1 ${color === c ? "border-sea" : "border-transparent"}`}>
                    <span className="block size-8 rounded-full border border-[#8a8d90]" style={{ background: hex }} />
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        )}
        {step === 1 && (
          <>
            <p className="leading-snug">The distance you are sure of, before the tank is empty. The app never plans further than this without fuel.</p>
            <div role="group" aria-label="Kilometres or miles" className="flex gap-2">
              {([["km", "Kilometres"], ["mi", "Miles"]] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={dist === k} className={`chip flex-1 justify-center text-center ${dist === k ? "chip-on" : ""}`} onClick={() => inUnits(k)}>{t}</button>)}
            </div>
            <Stepper what="Distance on a full tank" value={max} by={size.tank} unit={u.unit} onChange={setMax} />
            {help ? (
              <section className="rounded-2xl bg-sand p-4">
                <h2 className="h2">Not sure?</h2>
                <p className="mb-2 text-[15px] text-muted">Fill in both and the app works it out.</p>
                <div className="flex gap-3">
                  <Field className="flex-1 !text-[15px]" label={dist === "mi" ? "Tank size, gallons" : "Tank size, litres"} inputMode="decimal" value={litres} onChange={(e) => tank(e.target.value, perLitre)} />
                  <Field className="flex-1 !text-[15px]" label={dist === "mi" ? "Miles per gallon" : "Km per litre"} inputMode="decimal" value={perLitre} onChange={(e) => tank(litres, e.target.value)} />
                </div>
                <button type="button" className="lnk -mb-2" onClick={() => setHelp(false)}>Close</button>
              </section>
            ) : (
              <section className="rounded-2xl bg-sand p-4">
                <p className="text-[15px] text-muted">The app will plan fuel about every</p>
                <p className="text-[26px] leading-tight font-bold">{refuel} {u.unit}</p>
                <p className="mt-0.5 mb-2.5 text-[15px] leading-snug text-muted">That leaves some in the tank. Change it if you like to fill up sooner or later.</p>
                <div className="flex gap-2.5">
                  <button type="button" className="btn-ghost flex-1" disabled={fuelAt(shift - size.tank) === refuel} onClick={() => setShift(shift - size.tank)}>Sooner</button>
                  <button type="button" className="btn-ghost flex-1" disabled={refuel >= max} onClick={() => setShift(shift + size.tank)}>Later</button>
                </div>
              </section>
            )}
            {!help && <button type="button" className="lnk self-start !min-h-9" onClick={() => setHelp(true)}>Not sure? Work it out</button>}
          </>
        )}
        {step === 2 && (
          <>
            <p className="leading-snug">The most you want to ride in a day on this bike. The app warns you when a day gets longer, and suggests a town to sleep in.</p>
            <Stepper what="Distance in one day" value={day} by={size.day} unit={u.unit} onChange={(n) => setDayIn(clamp(n, size.days[0], size.days[1]))} />
            <div>
              {DAYS.map(([t, s, km, miles]) => { const n = dist === "mi" ? miles : km; return (
                <button key={t} type="button" className="row" onClick={() => setDayIn(n)}>
                  <span className="flex-1"><span className="block text-[17px] leading-snug font-semibold">{t}</span><span className="block text-[15px] leading-snug text-muted">{s}</span></span>
                  <b className="text-[17px]">{n} {u.unit}</b>
                </button>
              ); })}
            </div>
            <p className="text-[15px] leading-snug text-muted">A guide only. Wind, gravel and mountain roads make a day longer.</p>
          </>
        )}
        <div className="mt-auto space-y-3">
          <Problem>{error}</Problem>
          <button className="btn w-full" disabled={pending}>{pending ? <Busy>Saving</Busy> : step < 2 ? "Next" : "Save my bike"}</button>
        </div>
      </form>
    </div>
  );
}
