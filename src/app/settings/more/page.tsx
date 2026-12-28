import SaveButton from "@/components/SaveButton";
import { RowLink } from "@/components/Screen";
import { saveAllModes, saveMaxDayKm, saveRideHours } from "@/app/actions";
import { allModesOn, maxDayKm, maxRideHours } from "@/lib/trips";
import { isAdmin } from "@/lib/admin";
import { mapServiceStatus } from "@/lib/geoapify";
import { units } from "@/lib/myUnits";

export default async function More() {
  const u = await units();
  const dayKm = await maxDayKm();
  const hours = await maxRideHours();
  const allModes = await allModesOn();
  const mapService = (await isAdmin()) ? await mapServiceStatus() : null;
  return (
    <>
      <form id="ride-hours" action={saveRideHours} className="card scroll-mt-24 space-y-2">
        <h2 className="h2">Riding hours a day</h2>
        <p className="muted">The most time you want to spend on the bike in a day. Rests, fuel stops and borders come on top, so 6 hours of riding can be a day of 9 to 10 hours. A day is too long when it goes over these hours or over the bike&apos;s {u.unit}, whichever comes first.</p>
        <div className="flex items-end gap-2">
          <label className="flex-1"><span className="label">Max hours on the bike per day</span>
            <input name="max_ride_hours" type="number" min={1} max={16} step={0.5} className="input" defaultValue={hours} /></label>
          <SaveButton label="Save" />
        </div>
      </form>

      <form id="day-limit" action={saveMaxDayKm} className="card scroll-mt-24 space-y-2">
        <h2 className="h2">General daily limit</h2>
        <p className="muted">Each motorcycle has its own daily limit (in Settings, under the bike), and a trip uses its bike&apos;s limit. This general limit is for days without a bike limit.</p>
        <div className="flex items-end gap-2">
          <input type="hidden" name="units" value={u.choice.dist} />
          <label className="flex-1"><span className="label">Max {u.unit} per day</span>
            <input name="max_day_km" type="number" min={1} className="input" defaultValue={u.n(dayKm)} /></label>
          <SaveButton label="Save" />
        </div>
      </form>

      <form action={saveAllModes} className="card space-y-2">
        <h2 className="h2">Air and car trips</h2>
        <p className="muted">Switched off for now, so the app shows only motorcycle trips (with or without a support vehicle). Switching this on brings back Air, Vehicle / car and Mixed in the new-trip wizard, and shows your existing air and car-only trips again. Nothing is deleted.</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="all_modes" value="on" defaultChecked={allModes} className="h-5 w-5" />
          <span>Show air and car-only trips</span>
        </label>
        <SaveButton label="Save" />
      </form>
      <RowLink href="/settings/checklist" title="Checklist" sub="Things to do before a trip" />
      {mapService && <p className="muted border-t border-line pt-3">Map service: {mapService}</p>}
    </>
  );
}
