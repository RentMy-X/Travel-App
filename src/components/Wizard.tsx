"use client";

import { Busy } from "./Spinner";

import { useMemo, useRef, useState, useTransition } from "react";
import MyTripsButton from "./MyTripsButton";
import PickArea from "./PickArea";
import PlacePicker from "./PlacePicker";
import { createTrip } from "@/app/actions";
import { buildItinerary, type Draft } from "@/lib/itinerary";
import { withTyped } from "@/lib/activities";
import { ASK_SLEEPING } from "@/lib/sleeping";
import { Tick } from "./AddForm";
import { NAME_MAX, NO_NAME } from "@/lib/title";
import { addDays, fmtRange, today, tripDay } from "@/lib/dates";
import { DIRECTION_LABEL, MODE_LABEL, type Direction, type Mode, type Place, type TripMode, type Vehicle } from "@/lib/types";

const DIRECTION_HINT: Record<Direction, string> = {
  return: "Two legs on different dates",
  sameday: "Out and back on one day",
  circular: "A loop through several stops, back home",
  oneway: "Not coming back as part of this trip",
};
const MODE_ICON: Record<TripMode, string> = { air: "✈️", car: "🚙", motorcycle: "🏍️", moto_support: "🏍️🚙", mixed: "🔀" };
const LEG_MODES: Mode[] = ["car", "motorcycle", "moto_support", "air"];

type Step = "kind" | "direction" | "mode" | "places" | "dates" | "legs" | "stay" | "activities" | "confirm";

// The trip purpose question is switched off for now: every trip is Leisure (Jesse, Dec 22). Set to true to ask again.
const ASK_PURPOSE = false;

export default function Wizard(props: {
  kinds: string[]; activities: string[]; accommodation: string[]; vehicles: Vehicle[]; recent: Place[]; home: Place | null; allModes: boolean;
}) {
  const cars = props.vehicles.filter((v) => v.kind === "car");
  const bikes = props.vehicles.filter((v) => v.kind === "motorcycle");
  const [d, setD] = useState<Draft>({
    kind: ASK_PURPOSE ? "" : "Leisure", direction: "return", mode: props.allModes ? "car" : "motorcycle", carId: cars[0]?.id ?? null, bikeId: bikes[0]?.id ?? null,
    start: props.home, destination: null, via: [], stops: [{ place: null, nights: 1 }],
    startDate: addDays(today(), 7), endDate: addDays(today(), 9), legModes: [], legVehicles: [],
    accommodation: [], activities: [], name: "",
  });
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const [step, setStep] = useState<Step>(ASK_PURPOSE ? "kind" : "direction");
  const [otherKind, setOtherKind] = useState("");
  const [otherActivity, setOtherActivity] = useState("");
  const [camping, setCamping] = useState(false); // for the whole trip, while the app doesn't ask per town
  const [activityList, setActivityList] = useState(props.activities);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const it = useMemo(() => buildItinerary(d), [d]);
  const usesVehicle = (m: TripMode) => m === "car" || m === "mixed";
  const usesBike = (m: TripMode) => m === "motorcycle" || m === "moto_support";

  const steps: Step[] = [...(ASK_PURPOSE ? ["kind" as Step] : []), "direction", "mode", "places", "dates", ...(d.mode === "mixed" ? ["legs" as Step] : []),
    ...(ASK_SLEEPING && it && it.stays.length ? ["stay" as Step] : []), "activities", "confirm"];
  const idx = steps.indexOf(step);
  const go = (s: Step) => { setError(null); setHint(null); setStep(s); window.scrollTo(0, 0); };
  /** On from the first step, only once the trip has a name. */
  const goNamed = (s: Step) => {
    if (d.name.trim()) return go(s);
    setHint(NO_NAME);
    document.getElementById("trip-name")?.focus();
  };
  /** What is typed counts as chosen, also without a tap on Add (Jesse, Dec 31). */
  const addTyped = () => {
    const a = withTyped(d.activities, otherActivity, activityList);
    setActivityList([...new Set([...activityList, ...a])]); set({ activities: a }); setOtherActivity("");
  };
  const next = () => { addTyped(); go(steps[Math.min(idx + 1, steps.length - 1)]); };
  const back = () => { addTyped(); go(steps[Math.max(idx - 1, 0)]); };

  const placesOk = d.start && (d.direction === "circular" ? d.stops.some((s) => s.place) && d.stops.every((s) => s.place) : !!d.destination);
  const datesOk = !!it;
  // What is still missing on the "Where?" step (Jesse, Dec 24: a faded Next said nothing), and the field to go to.
  const missing: [string, string] | null = !d.start ? ["Choose a start first", "pick-start"]
    : d.direction === "circular" ? (() => { const i = d.stops.findIndex((x) => !x.place); return i < 0 ? null : [d.stops.length > 1 ? `Choose stop ${i + 1} first` : "Choose a stop first", `pick-stop-${i}`] as [string, string]; })()
    : !d.destination ? ["Choose a destination first", "pick-destination"] : null;
  const [hint, setHint] = useState<string | null>(null);
  const tryNext = () => {
    if (step === "places" && missing) {
      setHint(missing[0]);
      const el = document.getElementById(missing[1]);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.querySelector("input")?.focus({ preventScroll: true });
      return;
    }
    if (step === "dates" && !datesOk) { setHint(d.startDate ? "Check the dates first" : "Choose the date you leave first"); return; }
    setHint(null);
    next();
  };



  // One save at a time: a second tap while the first is still saving would make the trip twice.
  const saving = useRef(false);
  const submit = () => {
    if (saving.current) return;
    saving.current = true;
    start(async () => {
      try {
        const r = await createTrip({ ...d, name: d.name.trim(), ...(ASK_SLEEPING ? {} : { accommodation: (it?.stays ?? []).map(() => (camping ? "Camping" : "")) }) });
        if (r?.error) setError(r.error);
      } catch (e) {
        if (String((e as Error)?.message ?? e).includes("NEXT_REDIRECT")) throw e;
        setError("The trip couldn't be saved. If the app was just updated, reload the page and try again.");
      } finally {
        saving.current = false;
      }
    });
  };

  return (
    <main className="mx-auto max-w-xl px-4 pb-40 pt-4">
      <div className="mb-4 flex gap-1" aria-hidden>
        {steps.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= idx ? "bg-sea" : "bg-line"}`} />)}
      </div>

      {idx === 0 && (
        <label className="mb-5 block">
          <span className="label">Name of your trip</span>
          <input id="trip-name" className="input" required maxLength={NAME_MAX} value={d.name} onChange={(e) => { setHint(null); set({ name: e.target.value }); }} />
        </label>
      )}

      {step === "kind" && (
        <section className="space-y-3">
          <h2 className="h1">What kind of trip?</h2>
          {props.kinds.map((k) => (
            <button key={k} type="button" className={`choice ${d.kind === k ? "choice-on" : ""}`} onClick={() => { set({ kind: k }); goNamed("direction"); }}>
              <span className="text-lg font-medium">{k}</span>
            </button>
          ))}
          <div className="card space-y-2">
            <label className="label" htmlFor="ok">Other</label>
            <div className="flex gap-2">
              <input id="ok" className="input" value={otherKind} placeholder="e.g. Family visit, Rally" onChange={(e) => setOtherKind(e.target.value)} />
              <button type="button" className="btn" disabled={!otherKind.trim()} onClick={() => { set({ kind: otherKind.trim() }); goNamed("direction"); }}>Next</button>
            </div>
            <p className="muted">It will be offered as an option next time.</p>
          </div>
        </section>
      )}

      {step === "direction" && (
        <section className="space-y-3">
          <h2 className="h1">Which way?</h2>
          {(Object.keys(DIRECTION_LABEL) as Direction[]).map((k) => (
            <button key={k} type="button" className={`choice ${d.direction === k ? "choice-on" : ""}`} onClick={() => { set({ direction: k }); goNamed("mode"); }}>
              <span>
                <span className="block text-lg font-medium">{DIRECTION_LABEL[k]}</span>
                <span className="muted">{DIRECTION_HINT[k]}</span>
              </span>
            </button>
          ))}
        </section>
      )}

      {step === "mode" && (
        <section className="space-y-3">
          <h2 className="h1">How are you travelling?</h2>
          {(Object.keys(MODE_LABEL) as TripMode[]).filter((k) => props.allModes || k === "motorcycle" || k === "moto_support").map((k) => (
            <button key={k} type="button" className={`choice ${d.mode === k ? "choice-on" : ""}`} onClick={() => set({ mode: k })}>
              <span className="w-12 text-2xl">{MODE_ICON[k]}</span>
              <span className="text-lg font-medium">{MODE_LABEL[k]}</span>
            </button>
          ))}
          {usesBike(d.mode) && bikes.length > 0 && (
            <VehicleSelect label="Motorcycle" list={bikes} value={d.bikeId} onChange={(id) => set({ bikeId: id })} />
          )}
          {usesVehicle(d.mode) && cars.length > 0 && (
            <VehicleSelect label="Vehicle" list={cars} value={d.carId} onChange={(id) => set({ carId: id })} />
          )}
        </section>
      )}

      {step === "places" && (
        <PickArea places={[d.start, ...(d.direction === "circular" ? d.stops.map((s) => s.place) : [...d.via.filter((v) => v.name), d.destination])]}><section className="space-y-4">
          <h2 className="h1">Where?</h2>
          <div id="pick-start"><PlacePicker label="Start" value={d.start} onChange={(p) => { setHint(null); set({ start: p }); }} recent={props.recent} /></div>
          {d.direction === "circular" ? (
            <>
              {(() => {
                const dayTrip = d.stops.every((x) => x.nights === 0);
                return (
                  <label className="flex items-center gap-3 rounded-xl border border-line bg-white p-3">
                    <input type="checkbox" className="size-5" checked={dayTrip}
                      onChange={(e) => set({ stops: d.stops.map((x) => ({ ...x, nights: e.target.checked ? 0 : 1 })) })} />
                    <span className="text-sm"><b>Day trip</b>: back at the start the same day. The stops are turnaround or via points.</span>
                  </label>
                );
              })()}
              {d.stops.map((s, i) => (
                <div key={i} id={`pick-stop-${i}`} className="card space-y-3">
                  <PlacePicker
                    label={`Stop ${i + 1}`}
                    value={s.place}
                    recent={props.recent}
                    onChange={(p) => { setHint(null); set({ stops: d.stops.map((x, j) => (j === i ? { ...x, place: p } : x)) }); }}
                    onRemove={d.stops.length > 1 ? () => set({ stops: d.stops.filter((_, j) => j !== i) }) : undefined}
                  />
                  {!d.stops.every((x) => x.nights === 0) && (
                    <label className="flex items-center gap-3">
                      <span className="label m-0 flex-1">Nights here</span>
                      <input type="number" min={1} max={60} className="input w-20" value={s.nights}
                        onChange={(e) => set({ stops: d.stops.map((x, j) => (j === i ? { ...x, nights: Math.max(1, +e.target.value || 1) } : x)) })} />
                    </label>
                  )}
                </div>
              ))}
              <button type="button" className="btn-ghost w-full" onClick={() => set({ stops: [...d.stops, { place: null, nights: d.stops.every((x) => x.nights === 0) ? 0 : 1 }] })}>＋ Add stop</button>
              <p className="muted">The last leg goes back to the start. To pass through a place on a longer trip, add it as a via point on the Route planning tab.</p>
            </>
          ) : (
            <>
              <div id="pick-destination"><PlacePicker label="Destination" value={d.destination} onChange={(p) => { setHint(null); set({ destination: p }); }} recent={props.recent} /></div>
              {d.via.map((v, i) => (
                <PlacePicker key={i} label={`Via ${i + 1}`} value={v.name ? v : null}
                  onChange={(p) => set({ via: p ? d.via.map((x, j) => (j === i ? p : x)) : d.via })}
                  onRemove={() => set({ via: d.via.filter((_, j) => j !== i) })} />
              ))}
              {d.mode !== "air" && (
                <button type="button" className="btn-ghost w-full" onClick={() => set({ via: [...d.via, { name: "", lat: 0, lon: 0 }] })}>＋ Add a via point</button>
              )}
              {d.mode !== "air" && <p className="muted">Via points steer the route for fuel stops. Match them to the route in your GPS app.</p>}
            </>
          )}
        </section></PickArea>
      )}

      {step === "dates" && (
        <section className="space-y-4">
          <h2 className="h1">When?</h2>
          <label className="block">
            <span className="label">{d.direction === "sameday" ? "Date" : "Leaving on"}</span>
            <input type="date" className="input" value={d.startDate}
              onChange={(e) => set({ startDate: e.target.value, endDate: d.endDate < e.target.value ? e.target.value : d.endDate })} />
          </label>
          {d.direction === "return" && (
            <label className="block">
              <span className="label">Coming back on</span>
              <input type="date" className="input" min={d.startDate} value={d.endDate} onChange={(e) => set({ endDate: e.target.value })} />
            </label>
          )}
          {d.direction === "oneway" && (
            <label className="block">
              <span className="label">Staying at the destination until (optional)</span>
              <input type="date" className="input" min={d.startDate} value={d.endDate} onChange={(e) => set({ endDate: e.target.value })} />
            </label>
          )}
          {it && <Summary it={it} />}
          {!it && <p className="text-sm text-alert">Check the dates: the return can&apos;t be before you leave.</p>}
        </section>
      )}

      {step === "legs" && it && (
        <section className="space-y-3">
          <h2 className="h1">How is each leg travelled?</h2>
          {it.legs.map((l, i) => {
            const m = d.legModes[i] ?? "car";
            const list = m === "air" ? [] : m === "car" ? cars : bikes;
            return (
              <div key={i} className="card space-y-2">
                <p className="font-medium">{tripDay(it.legs[0].day, l.day)}: {l.from_place.name.split(",")[0]} → {l.to_place.name.split(",")[0]}</p>
                <div className="flex flex-wrap gap-2">
                  {LEG_MODES.map((k) => (
                    <button key={k} type="button" className={`chip ${m === k ? "chip-on" : ""}`}
                      onClick={() => {
                        const lm = [...d.legModes]; const lv = [...d.legVehicles];
                        lm[i] = k; lv[i] = k === "air" ? null : (k === "car" ? cars : bikes)[0]?.id ?? null;
                        set({ legModes: lm, legVehicles: lv });
                      }}>
                      {MODE_ICON[k]} {MODE_LABEL[k]}
                    </button>
                  ))}
                </div>
                {list.length > 0 && (
                  <VehicleSelect label="Vehicle" list={list} value={d.legVehicles[i] ?? list[0].id}
                    onChange={(id) => { const lv = [...d.legVehicles]; lv[i] = id; set({ legVehicles: lv }); }} />
                )}
              </div>
            );
          })}
        </section>
      )}

      {step === "stay" && it && (
        <section className="space-y-3">
          <h2 className="h1">Where are you staying?</h2>
          {it.stays.map((s, i) => (
            <div key={i} className="card space-y-2">
              <p className="font-medium">{s.place.name.split(",")[0]} <span className="muted">· {fmtRange(s.check_in, s.check_out)}</span></p>
              <div className="flex flex-wrap gap-2">
                {props.accommodation.map((a) => (
                  <button key={a} type="button" className={`chip ${d.accommodation[i] === a ? "chip-on" : ""}`}
                    onClick={() => { const acc = [...d.accommodation]; acc[i] = a; set({ accommodation: acc }); }}>{a}</button>
                ))}
              </div>
              <input className="input" placeholder="Or type another…" value={props.accommodation.includes(d.accommodation[i] ?? "") ? "" : d.accommodation[i] ?? ""}
                onChange={(e) => { const acc = [...d.accommodation]; acc[i] = e.target.value; set({ accommodation: acc }); }} />
            </div>
          ))}
        </section>
      )}

      {step === "activities" && (
        <section className="space-y-3">
          <h2 className="h1">Anything planned?</h2>
          <p className="muted">Pick all that apply. Clothing and packing adjust to these.</p>
          <div className="flex flex-wrap gap-2">
            {activityList.map((a) => {
              const on = d.activities.includes(a);
              return (
                <button key={a} type="button" className={`chip ${on ? "chip-on" : ""}`}
                  onClick={() => set({ activities: on ? d.activities.filter((x) => x !== a) : [...d.activities, a] })}>{a}</button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <input className="input" placeholder="Add another activity" value={otherActivity} onChange={(e) => setOtherActivity(e.target.value)} />
            <button type="button" className="btn-ghost" disabled={!otherActivity.trim()} onClick={addTyped}>Add</button>
          </div>
          {!ASK_SLEEPING && !!it?.stays.length && <Tick checked={camping} onChange={setCamping} title="Camping on the way" sub="Tent and camping gear go on the packing list" />}
        </section>
      )}

      {step === "confirm" && it && (
        <section className="space-y-4">
          <h2 className="h1">Check and create</h2>
          <div className="card space-y-1 text-sm">
            <p>{ASK_PURPOSE && <><b>{d.kind}</b> · </>}{DIRECTION_LABEL[d.direction]} · {MODE_LABEL[d.mode]}</p>
            {d.activities.length > 0 && <p>Activities: {d.activities.join(", ")}</p>}
            {camping && !!it.stays.length && <p>Camping on the way</p>}
          </div>
          <Summary it={it} accommodation={d.accommodation} />
          {error && <p className="text-sm text-alert">{error}</p>}
          <p className="muted">Next you&apos;ll see your route, day by day. The packing list is ready there too.</p>
        </section>
      )}

      <nav className="fixed inset-x-0 bottom-0 pb-[env(safe-area-inset-bottom)] z-[1000] border-t border-line bg-paper/95 backdrop-blur">
        {hint && <p className="mx-auto max-w-xl px-4 pt-2 text-sm font-medium text-alert">{hint}</p>}
        <div className="mx-auto flex max-w-xl gap-2 px-4 py-3">
          <MyTripsButton losesAnswers={idx > 0} />
          {idx > 0 && <button type="button" className="btn-ghost flex-1" onClick={back}>Back</button>}
          {step === "confirm" ? (
            <button type="button" className="btn flex-[2]" onClick={submit} disabled={pending}>{pending ? <Busy>Creating… (fetching weather)</Busy> : "Create trip"}</button>
          ) : step !== "kind" && step !== "direction" ? (
            <button type="button" className={`btn flex-[2] ${(step === "places" && !placesOk) || (step === "dates" && !datesOk) ? "opacity-50" : ""}`} onClick={tryNext}
              aria-disabled={(step === "places" && !placesOk) || (step === "dates" && !datesOk)}>Next</button>
          ) : null}
        </div>
      </nav>
    </main>
  );
}

function VehicleSelect({ label, list, value, onChange }: { label: string; list: Vehicle[]; value: number | null; onChange: (id: number) => void }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <select className="input" value={value ?? ""} onChange={(e) => onChange(+e.target.value)}>
        {list.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
      </select>
    </label>
  );
}

function Summary({ it, accommodation }: { it: NonNullable<ReturnType<typeof buildItinerary>>; accommodation?: string[] }) {
  return (
    <ol className="card space-y-2 text-sm">
      {it.legs.map((l, i) => (
        <li key={i}>
          <span className="font-medium">{tripDay(it.legs[0].day, l.day)}</span>: {l.from_place.name.split(",")[0]} → {l.to_place.name.split(",")[0]}
          {l.via.length > 0 && <span className="muted"> via {l.via.map((v) => v.name.split(",")[0]).join(", ")}</span>}
          {it.stays.filter((s) => s.check_in === l.day && s.place.name === l.to_place.name).map((s) => (
            <span key={s.seq} className="muted block pl-4">
              🛏️ {Math.round((Date.parse(s.check_out) - Date.parse(s.check_in)) / 86400000)} night(s){accommodation?.[s.seq] ? `, ${accommodation[s.seq]}` : ""}
            </span>
          ))}
        </li>
      ))}
    </ol>
  );
}
