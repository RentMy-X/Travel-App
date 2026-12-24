import ActionButton from "@/components/ActionButton";
import SaveButton from "@/components/SaveButton";
import BikeIcon, { BIKE_COLORS, BIKE_ICONS } from "@/components/BikeIcon";
import { allowStation, deleteOption, saveAllModes, saveMaxDayKm, saveVehicle } from "@/app/actions";
import { allModesOn, maxDayKm, options, vehicles } from "@/lib/trips";
import { mapServiceStatus } from "@/lib/geoapify";
import { sql } from "@/lib/db";

export default async function Settings() {
  const vs = await vehicles();
  const kinds = await options("kind");
  const acts = await options("activity");
  const accs = await options("accommodation");
  const dayKm = await maxDayKm();
  const mapService = await mapServiceStatus();
  const skipped = await sql<{ id: number; label: string; skipped_at: string }[]>`select id, label, skipped_at::date::text as skipped_at from travel.skipped_stations order by skipped_at desc`;
  const allModes = await allModesOn();
  return (
    <>
      <form id="day-limit" action={saveMaxDayKm} className="card scroll-mt-24 space-y-2">
        <h2 className="h2">General daily limit</h2>
        <p className="muted">Each motorcycle has its own daily limit (below, under Vehicles), and a trip uses its bike&apos;s limit. Support vehicles follow the bike. This general limit is for days without a bike limit.</p>
        <div className="flex items-end gap-2">
          <label className="flex-1"><span className="label">Max km per day</span>
            <input name="max_day_km" type="number" min={1} className="input" defaultValue={dayKm} /></label>
          <SaveButton label="Save" />
        </div>
      </form>

      <section className="space-y-2">
        <h2 className="h2">Vehicles</h2>
        <p className="muted">Fuel stops are planned around the refuel distance and never past the maximum.</p>
        {[...vs, null].map((v) => (
          <form key={v?.id ?? "new"} id={v ? `vehicle-${v.id}` : "vehicle-new"} action={saveVehicle} className="card scroll-mt-28 space-y-2">
            <input type="hidden" name="id" value={v?.id ?? ""} />
            <div className="flex gap-2">
              <input name="name" className="input" defaultValue={v?.name} placeholder="New vehicle name" />
              <select name="kind" className="input w-36" defaultValue={v?.kind ?? "car"}>
                <option value="car">Car / 4x4</option>
                <option value="motorcycle">Motorcycle</option>
              </select>
            </div>
            <div className="flex items-end gap-2">
              <label className="flex-1"><span className="label">Refuel every (km)</span><input name="refuel_km" type="number" className="input" defaultValue={v?.refuel_km ?? 300} /></label>
              <label className="flex-1"><span className="label">Max range (km)</span><input name="max_km" type="number" className="input" defaultValue={v?.max_km ?? 400} /></label>
            </div>
            {(!v || v.kind === "motorcycle") && (
              <label className="block"><span className="label">Max km per day (motorcycles)</span>
                <input name="max_day_km" type="number" min={1} className="input" defaultValue={v?.max_day_km ?? dayKm} /></label>
            )}
            {(!v || v.kind === "motorcycle") && (
              <fieldset>
                <legend className="label">Icon (motorcycles)</legend>
                <div className="flex gap-2">
                  {(Object.keys(BIKE_ICONS) as (keyof typeof BIKE_ICONS)[]).map((k) => (
                    <label key={k} className="flex flex-1 cursor-pointer flex-col items-center gap-1 rounded-xl border border-line p-2 text-xs has-[:checked]:border-sea has-[:checked]:bg-sand">
                      <input type="radio" name="icon" value={k} defaultChecked={(v?.icon ?? "superbike") === k} className="sr-only" />
                      <BikeIcon kind={k} color={v?.icon_color ?? "orange"} className="h-9 w-14" />
                      {BIKE_ICONS[k]}
                    </label>
                  ))}
                </div>
                <p className="label mt-2">Colour</p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(BIKE_COLORS).map(([c, { label, hex }]) => (
                    <label key={c} title={label} className="cursor-pointer rounded-full p-0.5 ring-sea has-[:checked]:ring-2">
                      <input type="radio" name="icon_color" value={c} defaultChecked={(v?.icon_color ?? "orange") === c} className="sr-only" />
                      <span className="block size-8 rounded-full border border-ink/30" style={{ background: hex }} />
                      <span className="sr-only">{label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="flex items-center justify-between">
              {v ? (
                <label className="flex items-center gap-2 text-sm">
                  <select name="active" className="input-sm" defaultValue={v.active ? "on" : "off"}><option value="on">In use</option><option value="off">Hidden</option></select>
                </label>
              ) : <span />}
              <SaveButton label={v ? "Save" : "Add vehicle"} />
            </div>
          </form>
        ))}
      </section>

      {([["kind", "Trip kinds", kinds], ["activity", "Activities", acts], ["accommodation", "Accommodation types", accs]] as const).map(([type, title, list]) => (
        <section key={type} className="card space-y-2">
          <h2 className="h2">{title}</h2>
          <p className="muted">New ones are added automatically when you type them in a trip.</p>
          <div className="flex flex-wrap gap-2">
            {list.map((o) => (
              <span key={o} className="chip">
                {o}
                <ActionButton action={deleteOption.bind(null, type, o)} confirmText={`Remove "${o}" from the choices?`} className="text-muted">✕</ActionButton>
              </span>
            ))}
          </div>
        </section>
      ))}
      <form action={saveAllModes} className="card space-y-2">
        <h2 className="h2">Air and car trips</h2>
        <p className="muted">Switched off for now, so the app shows only motorcycle trips (with or without a support vehicle). Switching this on brings back Air, Vehicle / car and Mixed in the new-trip wizard, and shows your existing air and car-only trips again. Nothing is deleted.</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="all_modes" value="on" defaultChecked={allModes} className="h-5 w-5" />
          <span>Show air and car-only trips</span>
        </label>
        <SaveButton label="Save" />
      </form>
      <section className="card space-y-2">
        <h2 className="h2">Skipped Refueling Points</h2>
        {skipped.length === 0 ? (
          <p className="muted text-sm">None. Tap &quot;Skip this stop&quot; under a fuel stop on Route planning, and that Refueling Point is never suggested again.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {skipped.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-2 py-2">
                <span>⛽ {k.label} <span className="muted">· skipped {k.skipped_at}</span></span>
                <ActionButton action={allowStation.bind(null, k.id)} className="text-sm text-sea underline">Allow again</ActionButton>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="muted px-1 text-sm">Map service: {mapService}</p>
    </>
  );
}
