import Link from "next/link";
import { setOwnActive } from "@/app/actions";
import ActionButton from "@/components/ActionButton";
import Icon from "@/components/Icon";
import { byCategory, ItemRows, ListTabs } from "@/components/ListRows";
import { RowBody, RowLink } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { units } from "@/lib/myUnits";
import { ruleText } from "@/lib/packing";
import { categories } from "@/lib/trips";
import type { ClothingRule, PackingItem } from "@/lib/types";
import { me } from "@/lib/riders";

/** The rider's own list, used for every new trip: their own items, and what came from the Default list. */
export default async function MyList() {
  const items = await sql<PackingItem[]>`select * from travel.packing_items where rider_id = ${await me()} order by sort, name`;
  const clothes = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${await me()} and active order by sort, id`;
  const u = await units();
  const order = await categories();
  const on = items.filter((i) => i.active), off = items.filter((i) => !i.active);
  const chevron = <Icon name="next" size={18} className="text-[#8a8d90] transition group-open:rotate-90" />;
  return (
    <>
      {(await isAdmin()) && <ListTabs on="own" />}
      {/* Also at the top, because the list is long (Jesse, Dec 30). */}
      <Link href="/settings/packing/item/new" className="btn w-full">Add an item</Link>
      <p className="text-[15px] leading-snug text-muted">This list is used for all your future trips. Trips you have planned follow your changes too, except those you have started packing for. Only you see it.</p>
      {/* Clothes are kept as amounts, not as items, and were missed here (Jesse, Dec 30). */}
      <section>
        <h2 className="text-[22px] leading-tight font-bold">Clothing</h2>
        <p className="mt-1 mb-2 text-[15px] leading-snug text-muted">The app works out how many to pack for each trip, from the days and the weather.</p>
        {clothes.map((r) => <RowLink key={r.id} href={`/settings/clothing/${r.id}`} title={r.name} sub={ruleText(r, u)} />)}
        <div className="border-t border-line"><Link href="/settings/clothing" className="lnk">{clothes.length ? "All clothing amounts" : "Choose your clothing"}</Link></div>
      </section>
      <h2 className="text-[22px] leading-tight font-bold">Your own items</h2>
      {byCategory(on.filter((i) => !i.default_id), order).map(([c, l]) => (
        <section key={c}><h3 className="h2 mb-1.5">{c}</h3><ItemRows items={l} base="/settings/packing/item" /></section>
      ))}
      {!on.some((i) => !i.default_id) && <p>None yet. Items you add yourself appear here.</p>}
      <section>
        <h2 className="mb-2 text-[22px] leading-tight font-bold">From the Default list</h2>
        {byCategory(on.filter((i) => i.default_id), order).map(([c, l]) => (
          <details key={c} className="group">
            <summary className="row cursor-pointer list-none"><RowBody title={c} sub={`${l.length} item${l.length === 1 ? "" : "s"}`} right={chevron} /></summary>
            <div className="pb-4 pl-3"><ItemRows items={l} base="/settings/packing/item" /></div>
          </details>
        ))}
        {off.length > 0 && (
          <details className="group">
            <summary className="row cursor-pointer list-none"><RowBody title="Taken off your list" sub={`${off.length} item${off.length === 1 ? "" : "s"}`} right={chevron} /></summary>
            <ul className="pb-4 pl-3">
              {off.map((i) => (
                <li key={i.id} className="row !min-h-[50px] !py-1"><span className="flex-1 font-semibold">{i.name}</span>
                  <ActionButton action={setOwnActive.bind(null, i.id, true)} className="lnk" pendingText="Saving…">Put back</ActionButton></li>
              ))}
            </ul>
          </details>
        )}
      </section>
      <Link href="/settings/packing/item/new" className="btn w-full">Add an item</Link>
    </>
  );
}
