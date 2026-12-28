import Link from "next/link";
import { setRuleActive, saveLaundryDays } from "@/app/actions";
import ActionButton from "@/components/ActionButton";
import Icon from "@/components/Icon";
import SaveButton from "@/components/SaveButton";
import { RowBody, RowLink } from "@/components/Screen";
import { sql } from "@/lib/db";
import { ruleText } from "@/lib/packing";
import { laundryDays } from "@/lib/trips";
import type { ClothingRule } from "@/lib/types";
import { me } from "@/lib/riders";
import { units } from "@/lib/myUnits";

/** How long one of each clothing item lasts the rider (Jesse, Dec 22 and 26: days per item, not items per day). */
export default async function ClothingAmounts() {
  const u = await units();
  const rules = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${await me()} order by sort, id`;
  const laundry = await laundryDays();
  const off = rules.filter((r) => !r.active);
  const chevron = <Icon name="next" size={18} className="text-[#8a8d90] transition group-open:rotate-90" />;
  return (
    <>
      <p className="text-[15px] leading-snug text-muted">How long one of each lasts you. The app works out how many to pack from the days and the weather.</p>
      <div>
        <details className="group">
          <summary className="row cursor-pointer list-none">
            <RowBody title={`Wash clothes every ${laundry} days`} sub={`On longer trips you pack for ${laundry} days`} right={<span className="font-semibold text-sea-dark">Change</span>} />
          </summary>
          <form action={saveLaundryDays} className="flex items-end gap-3 pb-4">
            <label className="flex-1"><span className="label">Days between washing</span><input name="laundry_days" type="number" inputMode="numeric" min={1} className="input" defaultValue={laundry} /></label>
            <SaveButton />
          </form>
        </details>
        {rules.filter((r) => r.active).map((r) => <RowLink key={r.id} href={`/settings/clothing/${r.id}`} title={r.name} sub={ruleText(r, u)} />)}
        {off.length > 0 && (
          <details className="group">
            <summary className="row cursor-pointer list-none"><RowBody title="Currently not used" sub={`${off.length} clothing item${off.length === 1 ? "" : "s"}`} right={chevron} /></summary>
            <ul className="pb-3 pl-3">
              {off.map((r) => (
                <li key={r.id} className="row !min-h-[50px] !py-1"><span className="flex-1 font-semibold">{r.name}</span>
                  <ActionButton action={setRuleActive.bind(null, r.id, true)} className="lnk" pendingText="Saving…">Put back</ActionButton></li>
              ))}
            </ul>
          </details>
        )}
        <div className="border-t border-line"><Link href="/settings/clothing/new" className="lnk">Add a clothing item</Link></div>
      </div>
    </>
  );
}
