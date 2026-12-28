import { notFound } from "next/navigation";
import { saveVehicle } from "@/app/actions";
import BikeIcon, { BIKE_COLORS, BIKE_ICONS } from "@/components/BikeIcon";
import SaveButton from "@/components/SaveButton";
import { allModesOn, maxDayKm, vehicles } from "@/lib/trips";
import { units } from "@/lib/myUnits";

export default async function VehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const u = await units();
  const { id } = await params;
  const v = id === "new" ? null : (await vehicles()).find((x) => String(x.id) === id);
  if (v === undefined) notFound();
  const dayKm = await maxDayKm();
  const cars = (await allModesOn()) || v?.kind === "car"; // otherwise the app has only motorcycles
  return (
    <>
      <p className="muted">Fuel stops are planned around the refuel distance and never past the maximum.</p>
      <form action={saveVehicle} className="space-y-5">
        <input type="hidden" name="id" value={v?.id ?? ""} />
        <input type="hidden" name="units" value={u.choice.dist} />
        <div className="flex gap-2">
          <input name="name" className="input" defaultValue={v?.name} placeholder={cars ? "New vehicle name" : "New motorcycle name"} />
          {cars ? (
            <select name="kind" className="input w-36" defaultValue={v?.kind ?? "motorcycle"}>
              <option value="car">Car / 4x4</option>
              <option value="motorcycle">Motorcycle</option>
            </select>
          ) : <input type="hidden" name="kind" value="motorcycle" />}
        </div>
        <div className="flex items-end gap-2">
          <label className="flex-1"><span className="label">Refuel every ({u.unit})</span><input name="refuel_km" type="number" className="input" defaultValue={u.n(v?.refuel_km ?? 300)} /></label>
          <label className="flex-1"><span className="label">Max range ({u.unit})</span><input name="max_km" type="number" className="input" defaultValue={u.n(v?.max_km ?? 400)} /></label>
        </div>
        {(!v || v.kind === "motorcycle") && (
          <label className="block"><span className="label">Max {u.unit} per day (motorcycles)</span>
            <input name="max_day_km" type="number" min={1} className="input" defaultValue={u.n(v?.max_day_km ?? dayKm)} /></label>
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
          <SaveButton label={v ? "Save" : cars ? "Add vehicle" : "Add motorcycle"} />
        </div>
      </form>
    </>
  );
}
