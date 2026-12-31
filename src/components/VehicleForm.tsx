"use client";

import { useRef, useState } from "react";
import { saveVehicle } from "@/app/actions";
import type { Vehicle } from "@/lib/types";
import { useWork } from "@/lib/useWork";
import BikeIcon, { BIKE_COLORS, BIKE_ICONS } from "./BikeIcon";
import { StepButtons, useSteps } from "./Steps";
import { useUnits } from "./UnitsProvider";

/** With more than one bike: whether this is the default, the bike new trips start with otherwise (null: this one, as the first in the list), and the one they start with once this is hidden. */
type Start = { isDefault: boolean; first: string | null; other: string };

/** A motorcycle (or a car, with those trips switched on): its name and limits, and then what it looks like. Both steps stay in the form, so that all of it is saved. */
export default function VehicleForm({ v, cars, dayKm, start }: { v: Vehicle | null; cars: boolean; dayKm: number; start: Start | null }) {
  const u = useUnits();
  const [pending, work] = useWork();
  const [kind, setKind] = useState(v?.kind ?? "motorcycle"), bike = kind === "motorcycle";
  const [color, setColor] = useState(v?.icon_color ?? "orange");
  const [active, setActive] = useState(v?.active ?? true), [def, setDef] = useState(!!start?.isDefault);
  const { step, go, last } = useSteps(bike ? 2 : 1, { pending });
  const form = useRef<HTMLFormElement>(null);
  const save = () => { if (form.current!.reportValidity()) work(() => saveVehicle(new FormData(form.current!))); };
  // With the default bike to choose as well, this goes next to the name, so that all of it stays on one screen.
  const beside = !!start && !cars;
  const inUse = v && <select name="active" aria-label="In use or hidden" className={beside ? "input w-28 shrink-0" : "input-sm min-h-11"} value={active ? "on" : "off"} onChange={(e) => setActive(e.target.value === "on")}><option value="on">In use</option><option value="off">Hidden</option></select>;
  return (
    <form ref={form} className="space-y-5" onSubmit={(e) => { e.preventDefault(); if (last) save(); else go(step + 1); }}>
      <input type="hidden" name="id" value={v?.id ?? ""} />
      <input type="hidden" name="units" value={u.choice.dist} />
      <div className={step ? "hidden" : "space-y-4"}>
        <div className="flex gap-2">
          <input name="name" className="input" required defaultValue={v?.name} placeholder={cars ? "New vehicle name" : "New motorcycle name"} />
          {cars ? (
            <select name="kind" className="input w-36" value={kind} onChange={(e) => setKind(e.target.value as Vehicle["kind"])}>
              <option value="car">Car / 4x4</option>
              <option value="motorcycle">Motorcycle</option>
            </select>
          ) : <input type="hidden" name="kind" value="motorcycle" />}
          {beside && inUse}
        </div>
        <div className="flex items-end gap-2">
          <label className="flex-1"><span className="label">Refuel every ({u.unit})</span><input name="refuel_km" type="number" className="input" defaultValue={u.n(v?.refuel_km ?? 300)} /></label>
          <label className="flex-1"><span className="label">Max range ({u.unit})</span><input name="max_km" type="number" className="input" defaultValue={u.n(v?.max_km ?? 400)} /></label>
        </div>
        <p className={`muted ${start ? "[@media(max-height:780px)]:hidden" : ""}`}>Fuel stops are planned around the refuel distance and never past the maximum.</p>
        {bike && (
          <label className="block"><span className="label">Max {u.unit} per day{cars ? " (motorcycles)" : ""}</span>
            <input name="max_day_km" type="number" min={1} className="input" defaultValue={u.n(v?.max_day_km ?? dayKm)} /></label>
        )}
        {!beside && inUse}
        {bike && start && (active ? (
          <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 border-t border-line pt-3 text-[17px] leading-snug font-semibold">
            <input type="hidden" name="default_asked" value="1" />
            <span>Default bike<span className="block text-[15px] font-normal text-muted">{def ? "New trips start with this bike by default, but you can change it in each trip, if necessary."
              : `New trips start with the default bike, currently ${start.first ? `the ${start.first}` : "this one, the first in your list"}. You can change it in each trip, if necessary.`}</span></span>
            <input type="checkbox" name="default_bike" className="size-[26px] shrink-0 accent-sea" checked={def} onChange={(e) => setDef(e.target.checked)} />
          </label>
        ) : start.isDefault && <p className="muted">This is your default bike. Once it is hidden, new trips start with the {start.other}.</p>)}
      </div>
      <div className={step ? "space-y-5" : "hidden"}>
        <fieldset>
          <legend className="h2 mb-2">Icon</legend>
          <div className="flex gap-2">
            {(Object.keys(BIKE_ICONS) as (keyof typeof BIKE_ICONS)[]).map((k) => (
              <label key={k} className="flex flex-1 cursor-pointer flex-col items-center gap-1 rounded-xl border border-line p-2 text-xs has-[:checked]:border-sea has-[:checked]:bg-sand">
                <input type="radio" name="icon" value={k} defaultChecked={(v?.icon ?? "superbike") === k} className="sr-only" />
                <BikeIcon kind={k} color={color} className="h-9 w-14" />
                {BIKE_ICONS[k]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="h2 mb-2">Colour</legend>
          <div className="flex flex-wrap gap-2">
            {Object.entries(BIKE_COLORS).map(([c, { label, hex }]) => (
              <label key={c} title={label} className="cursor-pointer rounded-full p-0.5 ring-sea has-[:checked]:ring-2">
                <input type="radio" name="icon_color" value={c} checked={color === c} onChange={() => setColor(c)} className="sr-only" />
                <span className="block size-10 rounded-full border border-ink/30" style={{ background: hex }} />
                <span className="sr-only">{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <StepButtons last={last} pending={pending} keep={v ? save : undefined} label={v ? "Save" : cars ? "Add vehicle" : "Add motorcycle"} />
    </form>
  );
}
