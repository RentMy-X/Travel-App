import SaveButton from "@/components/SaveButton";
import { saveMasterItem } from "@/app/actions";
import { sql } from "@/lib/db";
import { categories } from "@/lib/trips";
import type { PackingItem } from "@/lib/types";

export default async function MasterList() {
  const items = await sql<PackingItem[]>`select * from travel.packing_items order by active desc, category, name`;
  const cats = await categories();
  return (
    <>
      <p className="muted">
        Your master packing list, grouped by category. Pick a category or type a new one. Leave a condition empty to mean &quot;any&quot;. Separate several values with commas. Modes: air, car,
        motorcycle, moto_support. Items you add on a trip land here too.
      </p>
      <datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
      {[null, ...items].map((i) => (
        <details key={i?.id ?? "new"} className={`card ${i && !i.active ? "opacity-60" : ""}`} open={!i}>
          <summary className="cursor-pointer">
            {i ? (
              <>
                <span className="font-medium">{i.name}</span> <span className="muted">· {i.category}</span>
                {i.times_packed > 0 && <span className="muted"> · unused {i.times_unused}/{i.times_packed}</span>}
                {!i.active && <span className="muted"> · off</span>}
              </>
            ) : <span className="font-medium text-sea">＋ Add an item</span>}
          </summary>
          <form action={saveMasterItem} className="mt-3 space-y-2">
            <input type="hidden" name="id" value={i?.id ?? ""} />
            <div className="flex gap-2">
              <input name="name" className="input flex-[2]" defaultValue={i?.name} placeholder="Item" />
              <input name="category" list="cats" className="input flex-1" defaultValue={i?.category} placeholder="Category" />
            </div>
            <label className="block"><span className="label">Modes</span><input name="modes" className="input" defaultValue={i?.modes.join(", ")} /></label>
            <label className="block"><span className="label">Trip kinds</span><input name="kinds" className="input" defaultValue={i?.kinds.join(", ")} /></label>
            <label className="block"><span className="label">Activities</span><input name="activities" className="input" defaultValue={i?.activities.join(", ")} /></label>
            <label className="block"><span className="label">Accommodation</span><input name="accommodations" className="input" defaultValue={i?.accommodations.join(", ")} /></label>
            <div className="flex items-end gap-2">
              <label className="w-20"><span className="label">Qty</span><input name="qty" type="number" className="input" defaultValue={i?.qty ?? 1} /></label>
              <label className="flex-1"><span className="label">With a support vehicle</span>
                <select name="default_location" className="input" defaultValue={i?.default_location ?? "bag"}>
                  <option value="bag">In the support vehicle</option>
                  <option value="bike">On the bike</option>
                </select>
              </label>
              {i && (
                <label className="w-24"><span className="label">Status</span>
                  <select name="active" className="input" defaultValue={i.active ? "on" : "off"}><option value="on">On</option><option value="off">Off</option></select>
                </label>
              )}
            </div>
            <div className="text-right"><SaveButton label={i ? "Save" : "Add"} /></div>
          </form>
        </details>
      ))}
    </>
  );
}
