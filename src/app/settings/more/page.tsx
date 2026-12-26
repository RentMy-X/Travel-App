import SaveButton from "@/components/SaveButton";
import { RowLink } from "@/components/Screen";
import { saveAllModes, saveMaxDayKm } from "@/app/actions";
import { allModesOn, maxDayKm } from "@/lib/trips";
import { isAdmin } from "@/lib/admin";
import { mapServiceStatus } from "@/lib/geoapify";

export default async function More() {
  const dayKm = await maxDayKm();
  const allModes = await allModesOn();
  const mapService = (await isAdmin()) ? await mapServiceStatus() : null;
  return (
    <>
      <form id="day-limit" action={saveMaxDayKm} className="card scroll-mt-24 space-y-2">
        <h2 className="h2">General daily limit</h2>
        <p className="muted">Each motorcycle has its own daily limit (in Settings, under the bike), and a trip uses its bike&apos;s limit. Support vehicles follow the bike. This general limit is for days without a bike limit.</p>
        <div className="flex items-end gap-2">
          <label className="flex-1"><span className="label">Max km per day</span>
            <input name="max_day_km" type="number" min={1} className="input" defaultValue={dayKm} /></label>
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
