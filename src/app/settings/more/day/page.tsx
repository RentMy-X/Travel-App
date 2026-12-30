import { saveMaxDayKm } from "@/app/actions";
import OneSetting from "@/components/OneSetting";
import { units } from "@/lib/myUnits";
import { maxDayKm } from "@/lib/trips";

export default async function DayLimit() {
  const u = await units();
  return (
    <OneSetting save={saveMaxDayKm} back="/settings/more">
      <input type="hidden" name="units" value={u.choice.dist} />
      <label className="block"><span className="label">Max {u.unit} per day</span>
        <input name="max_day_km" type="number" min={1} className="input" defaultValue={u.n(await maxDayKm())} /></label>
      <p className="muted">Each motorcycle has its own daily limit (in My Settings, under the bike), and a trip uses its bike&apos;s limit. This general limit is for days without a bike limit.</p>
    </OneSetting>
  );
}
