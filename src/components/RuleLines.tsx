"use client";

import Icon from "./Icon";
import type { Form } from "./ItemForms";
import { useUnits } from "./UnitsProvider";
import type { ItemView } from "@/lib/itemView";
import { amountText, limitsText, UNCATEGORIZED, weatherText } from "@/lib/packing";

/** One line that opens a question. */
export function Line({ label, value, onClick }: { label: string; value: string; onClick: () => void }) {
  return (
    <button type="button" className="flex min-h-[46px] short:min-h-[42px] w-full items-center gap-3 border-t border-line py-1.5 text-left" onClick={onClick}>
      <span className="text-[17px] font-semibold">{label}</span><span className="min-w-0 flex-1 text-right leading-snug text-muted">{value}</span><Icon name="next" size={16} className="text-[#8a8d90]" />
    </button>
  );
}

/** The rule of an item, a line for each part: the same when it is added and when it is changed. `once`: only for one trip, so just how many. */
export default function RuleLines({ item, open, once }: { item: ItemView; open: (f: Form) => void; once?: boolean }) {
  const u = useUnits(), { amount, when, trips } = item, own = when.activities.filter((a) => a !== UNCATEGORIZED);
  const only = trips && [trips.border && "Border crossings", trips.camping && "Camping", trips.support && "With a support vehicle"].filter(Boolean).join(", ");
  return (
    <>
      <Line label="How many" value={once ? String(amount.fixed) : amountText(amount)} onClick={() => open("amount")} />
      {!once && <>
        <Line label="Weather" value={weatherText(when, u)} onClick={() => open("when")} />
        <Line label="Activities" value={when.activities.includes(UNCATEGORIZED) ? `${UNCATEGORIZED}, choose again` : own.length ? own.join(", ") : "Any"} onClick={() => open("when")} />
        {!trips && amount.days_per_item != null && <Line label="Least and most" value={limitsText(amount)} onClick={() => open("limits")} />}
        {trips && <Line label="Trips" value={only || "All trips"} onClick={() => open("trips")} />}
      </>}
    </>
  );
}
