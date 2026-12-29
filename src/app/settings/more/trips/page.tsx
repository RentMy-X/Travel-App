import { saveAllModes } from "@/app/actions";
import OneSetting from "@/components/OneSetting";
import { allModesOn } from "@/lib/trips";

export default async function TripKinds() {
  return (
    <OneSetting save={saveAllModes} back="/settings/more">
      <label className="flex min-h-11 items-center gap-3 text-[17px] font-semibold">
        <input type="checkbox" name="all_modes" value="on" defaultChecked={await allModesOn()} className="size-[26px] shrink-0 accent-sea" />
        <span>Show air and car-only trips</span>
      </label>
      <p className="muted">Switched off for now, so the app shows only motorcycle trips (with or without a support vehicle). Switching this on brings back Air, Vehicle / car and Mixed in the new-trip wizard, and shows your existing air and car-only trips again. Nothing is deleted.</p>
    </OneSetting>
  );
}
