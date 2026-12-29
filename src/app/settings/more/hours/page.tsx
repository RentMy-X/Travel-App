import { saveRideHours } from "@/app/actions";
import OneSetting from "@/components/OneSetting";
import { units } from "@/lib/myUnits";
import { maxRideHours } from "@/lib/trips";

export default async function RideHours() {
  const u = await units();
  return (
    <OneSetting save={saveRideHours} back="/settings">
      <p className="leading-snug">The most time you want to spend on the bike in a day.</p>
      <label className="block"><span className="label">Max hours on the bike per day</span>
        <input name="max_ride_hours" type="number" min={1} max={16} step={0.5} className="input" defaultValue={await maxRideHours()} /></label>
      <p className="muted">Rests, fuel stops and borders come on top, so 6 hours of riding can be a day of 9 to 10 hours. A day is too long when it goes over these hours or over the bike&apos;s {u.unit}, whichever comes first.</p>
    </OneSetting>
  );
}
