"use client";

import { useState } from "react";
import { saveFirstBike } from "@/app/accountActions";
import { useWork } from "@/lib/useWork";
import BikeIcon, { BIKE_COLORS } from "./BikeIcon";
import { Field, Problem } from "./Fields";
import { ScreenHead } from "./Screen";
import { Busy } from "./Spinner";

const KINDS = [["adventure", "Adventure"], ["offroad", "Off-road"], ["superbike", "Superbike"], ["classic", "Classic"]] as const;
const DAYS = [["Take it easy", "Time for stops and photos", 300], ["A normal day", "Most riders on tar roads", 400], ["Long days", "You are used to many hours riding", 500]] as const;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

function Stepper({ what, km, onChange }: { what: string; km: number; onChange: (n: number) => void }) {
  const b = "size-14 shrink-0 rounded-[14px] border border-[#b9bcbe] text-[26px] leading-none font-semibold active:bg-sand";
  return (
    <div role="group" aria-label={what} className="flex items-center gap-3">
      <button type="button" aria-label="Less" className={b} onClick={() => onChange(km - 10)}>−</button>
      <output className="flex-1 text-center text-[34px] leading-tight font-bold">{km} km</output>
      <button type="button" aria-label="More" className={b} onClick={() => onChange(km + 10)}>+</button>
    </div>
  );
}

/** A new rider's first bike in three steps. */
export default function BikeWizard() {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(""), [icon, setIcon] = useState("adventure"), [color, setColor] = useState("orange");
  const [max, setMaxKm] = useState(300), [shift, setShift] = useState(0), [day, setDayKm] = useState(400);
  const [litres, setLitres] = useState(""), [perLitre, setPerLitre] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, work] = useWork();
  // Fuel is planned at 80% of the tank, unless the rider wants it sooner or later.
  const fuelAt = (o: number) => clamp(Math.round((max * 0.8) / 10) * 10 + o, 50, max);
  const refuel = fuelAt(shift);
  const setMax = (n: number) => { setMaxKm(clamp(n, 80, 900)); setShift(0); };
  const tank = (l: string, k: string) => {
    setLitres(l); setPerLitre(k);
    const n = Math.floor((Number(l.replace(",", ".")) * Number(k.replace(",", "."))) / 10) * 10; // down: the distance must be sure
    if (n >= 80 && n <= 900) setMax(n);
  };
  const go = (n: number) => { setError(null); setStep(n); window.scrollTo(0, 0); };
  const next = () => {
    if (step === 0 && !name.trim()) { setError("Type what you ride first."); return; }
    if (step < 2) { go(step + 1); return; }
    work(async () => {
      const r = await saveFirstBike({ name, icon, color, max, refuel, day });
      if (r.error) setError(r.error);
    });
  };
  return (
    <div className="-mb-28 flex min-h-dvh flex-col">
      <ScreenHead title={["Add your bike", "How far on a full tank?", "How far in one day?"][step]} sub={step ? name.trim() : "You can add more bikes later, in Settings."} onBack={step ? () => go(step - 1) : undefined} />
      <div role="img" aria-label={`Step ${step + 1} of 3`} className="mx-auto flex w-full max-w-xl gap-1.5 px-5 pt-1 pb-3">
        {[0, 1, 2].map((k) => <span key={k} className={`h-1.5 flex-1 rounded-full ${k <= step ? "bg-sea" : "bg-line"}`} />)}
      </div>
      <form className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-5 pt-1.5 pb-[calc(24px+env(safe-area-inset-bottom))]" onSubmit={(e) => { e.preventDefault(); next(); }}>
        {step === 0 && (
          <>
            <Field label="What do you ride?" placeholder="For example, Honda CB500X" value={name} maxLength={80} autoComplete="off" onChange={(e) => { setName(e.target.value); setError(null); }} />
            <fieldset>
              <legend className="h2 mb-2">What does it look like?</legend>
              <div className="grid grid-cols-2 gap-2.5">
                {KINDS.map(([k, l]) => (
                  <button key={k} type="button" aria-pressed={icon === k} onClick={() => setIcon(k)} className={`flex min-h-[92px] flex-col items-center justify-center gap-1.5 rounded-[14px] text-[15px] font-semibold ${icon === k ? "border-2 border-sea bg-sand" : "border border-line"}`}>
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
            <Stepper what="Distance on a full tank" km={max} onChange={setMax} />
            <section className="rounded-2xl bg-sand p-4">
              <p className="text-[15px] text-muted">The app will plan fuel about every</p>
              <p className="text-[26px] leading-tight font-bold">{refuel} km</p>
              <p className="mt-0.5 mb-2.5 text-[15px] leading-snug text-muted">That leaves some in the tank. Change it if you like to fill up sooner or later.</p>
              <div className="flex gap-2.5">
                <button type="button" className="btn-ghost flex-1" disabled={fuelAt(shift - 10) === refuel} onClick={() => setShift(shift - 10)}>Sooner</button>
                <button type="button" className="btn-ghost flex-1" disabled={refuel >= max} onClick={() => setShift(shift + 10)}>Later</button>
              </div>
            </section>
            <section className="border-t border-line pt-3.5">
              <h2 className="h2">Not sure?</h2>
              <p className="mb-2 text-[15px] text-muted">Fill in both and the app works it out.</p>
              <div className="flex gap-3">
                <Field className="flex-1 !text-[15px]" label="Tank size, litres" inputMode="decimal" value={litres} onChange={(e) => tank(e.target.value, perLitre)} />
                <Field className="flex-1 !text-[15px]" label="Km per litre" inputMode="decimal" value={perLitre} onChange={(e) => tank(litres, e.target.value)} />
              </div>
            </section>
          </>
        )}
        {step === 2 && (
          <>
            <p className="leading-snug">The most you want to ride in a day on this bike. The app warns you when a day gets longer, and suggests a town to sleep in.</p>
            <Stepper what="Distance in one day" km={day} onChange={(n) => setDayKm(clamp(n, 100, 900))} />
            <div>
              {DAYS.map(([t, s, km]) => (
                <button key={km} type="button" className="row" onClick={() => setDayKm(km)}>
                  <span className="flex-1"><span className="block text-[17px] leading-snug font-semibold">{t}</span><span className="block text-[15px] leading-snug text-muted">{s}</span></span>
                  <b className="text-[17px]">{km} km</b>
                </button>
              ))}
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
