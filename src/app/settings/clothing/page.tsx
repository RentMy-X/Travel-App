import ActionButton from "@/components/ActionButton";
import SaveButton from "@/components/SaveButton";
import { deleteRule, saveLaundryDays, saveRule } from "@/app/actions";
import { laundryDays } from "@/lib/trips";
import { sql } from "@/lib/db";
import type { ClothingRule } from "@/lib/types";

const CONDS: [string, string, string][] = [
  ["always", "Always", ""],
  ["cold", "Cold days: low below (°C)", "12"],
  ["hot", "Hot days: high above (°C)", "25"],
  ["rain", "Rain chance at least (%)", "40"],
  ["activity", "Activity is", "Swimming"],
  ["kind", "Trip kind is", "Business"],
  ["mode", "Travel mode is (air, car, motorcycle, moto_support)", "motorcycle"],
];

export default async function ClothingRules() {
  const rules = await sql<ClothingRule[]>`select * from travel.clothing_rules order by sort, id`;
  const laundry = await laundryDays();
  return (
    <>
      <form action={saveLaundryDays} className="card flex items-end gap-2">
        <label className="flex-1">
          <span className="label">Pack clothes for at most (days)</span>
          <input name="laundry_days" type="number" min={1} className="input" defaultValue={laundry} />
          <span className="muted mt-1 block text-xs">Longer trips assume you wash clothes along the way.</span>
        </label>
        <SaveButton />
      </form>
      <p className="muted">
        Quantity = per day × days + fixed, then kept between min and max. For cold, hot and rain rules, &quot;days&quot; means only the
        days that match. Example: 1.5 shirts per day for 4 days = 6 shirts.
      </p>
      {[...rules, null].map((r) => (
        <form key={r?.id ?? "new"} action={saveRule} className={`card space-y-2 ${r && !r.active ? "opacity-60" : ""}`}>
          <input type="hidden" name="id" value={r?.id ?? ""} />
          <input name="name" className="input" defaultValue={r?.name} placeholder="New rule, e.g. Golf shirts" />
          <div className="grid grid-cols-4 gap-2">
            <label><span className="label">Per day</span><input name="per_day" type="number" step="0.1" className="input" defaultValue={r?.per_day ?? 0} /></label>
            <label><span className="label">Fixed</span><input name="fixed" type="number" className="input" defaultValue={r?.fixed ?? 0} /></label>
            <label><span className="label">Min</span><input name="min_qty" type="number" className="input" defaultValue={r?.min_qty ?? 0} /></label>
            <label><span className="label">Max</span><input name="max_qty" type="number" className="input" defaultValue={r?.max_qty ?? ""} placeholder="–" /></label>
          </div>
          <div className="flex gap-2">
            <select name="cond" className="input flex-[2]" defaultValue={r?.cond ?? "always"}>
              {CONDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <input name="cond_value" className="input flex-1" defaultValue={r?.cond_value ?? ""} placeholder="value" />
          </div>
          <div className="flex items-center justify-between gap-2">
            {r ? (
              <span className="flex items-center gap-3">
                <select name="active" className="input-sm" defaultValue={r.active ? "on" : "off"}><option value="on">On</option><option value="off">Off</option></select>
                <ActionButton action={deleteRule.bind(null, r.id)} confirmText={`Delete "${r.name}"?`} className="text-sm text-alert underline">Delete</ActionButton>
              </span>
            ) : <span />}
            <SaveButton label={r ? "Save" : "Add rule"} />
          </div>
        </form>
      ))}
    </>
  );
}
