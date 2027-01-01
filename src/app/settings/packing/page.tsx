import Link from "next/link";
import { setOwnActive, setRuleActive } from "@/app/actions";
import ActionButton from "@/components/ActionButton";
import Icon from "@/components/Icon";
import ListFile from "@/components/ListFile";
import { ItemRows, OwnRow } from "@/components/ListRows";
import Saved from "@/components/Saved";
import SideToggle from "@/components/SideToggle";
import { RowBody, RowLink } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { units } from "@/lib/myUnits";
import { ruleActivities, ruleText, uncategorized, UNCATEGORIZED } from "@/lib/packing";
import { categories, laundryDays } from "@/lib/trips";
import type { ClothingRule, PackingItem } from "@/lib/types";
import { me } from "@/lib/riders";

/** Everything the rider packs, in one list: own items, those from the Default list, and clothing (Jesse, Dec 30). item: just added, at: was open ("i5" or "c5"). */
export default async function MyList({ searchParams }: { searchParams: Promise<{ item?: string; at?: string }> }) {
  const { item: saved, at } = await searchParams, here = saved ?? at, u = await units();
  const items = await sql<PackingItem[]>`select * from travel.packing_items where rider_id = ${await me()} order by sort, name`;
  const clothes = await sql<ClothingRule[]>`select * from travel.clothing_rules where rider_id = ${await me()} order by sort, id`;
  const isLoose = (r: ClothingRule) => ruleActivities(r).includes(UNCATEGORIZED);
  const clothing = (r: ClothingRule) => {
    const row = <OwnRow key={r.id} href={`/settings/clothing/${r.id}`} title={r.name} sub={ruleText(r, u)} important={r.important} side={<SideToggle item={{ on: "clothes", id: Number(r.id) }} name={r.name} onBike={r.default_location === "bike"} />} />;
    return `c${r.id}` === saved ? <Saved key={r.id} under={r.category}>{row}</Saved> : row;
  };
  const rows = (l: PackingItem[]) => <ItemRows own items={l} base="/settings/packing/item" saved={saved?.startsWith("i") ? saved.slice(1) : undefined} u={u} />;
  const on = items.filter((i) => i.active), wear = clothes.filter((r) => r.active), washing = await laundryDays();
  const loose = on.filter((i) => uncategorized(i)), looseWear = wear.filter(isLoose);
  const off = [...items.filter((i) => !i.active).map((i) => ({ key: `i${i.id}`, name: i.name, back: setOwnActive.bind(null, i.id, true) })), ...clothes.filter((r) => !r.active).map((r) => ({ key: `c${r.id}`, name: r.name, back: setRuleActive.bind(null, r.id, true) }))];
  const chevron = <Icon name="next" size={18} className="text-[#8a8d90] transition group-open:rotate-90" />;
  return (
    <ListFile admin={await isAdmin()}>
      <Link href="/settings/packing/item/new" className="btn w-full">Add an item</Link>
      <p className="text-[15px] leading-snug text-muted">Everything you pack. The app chooses from it for each trip. You can also change it on a trip&apos;s own packing list.</p>
      <p className="text-[15px] leading-snug">Tap the bike or the vehicle to choose where an item goes when a support vehicle comes along.</p>
      {loose.length + looseWear.length > 0 && (
        <section>
          <h2 className="text-[22px] leading-tight font-bold">{UNCATEGORIZED}</h2>
          <p className="mt-1 mb-2 text-[15px] leading-snug text-muted">You removed the activity these were for. Open an item to choose again.</p>
          {rows(loose)}{looseWear.map(clothing)}
        </section>
      )}
      <section>
        {(await categories()).map((c) => {
          const l = on.filter((i) => i.category === c && !uncategorized(i)), rules = wear.filter((r) => r.category === c && !isLoose(r)), n = l.length + rules.length;
          if (!n) return null;
          return (
            <details key={c} className="group" open={l.some((i) => `i${i.id}` === here) || rules.some((r) => `c${r.id}` === here)}>
              <summary className="row cursor-pointer list-none"><RowBody title={c} sub={`${n} item${n === 1 ? "" : "s"}`} right={chevron} /></summary>
              <div className="pb-4 pl-3">
                {rows(l)}{rules.map(clothing)}
                {c === "Clothing" && <RowLink href="/settings/clothing" title={`You wash every ${washing} days`} sub={`On longer trips you pack clothes for ${washing} days`} right={<span className="font-semibold text-sea-dark">Change</span>} />}
              </div>
            </details>
          );
        })}
        {off.length > 0 && (
          <details className="group">
            <summary className="row cursor-pointer list-none"><RowBody title="Taken off your list" sub={`${off.length} item${off.length === 1 ? "" : "s"}`} right={chevron} /></summary>
            <ul className="pb-4 pl-3">
              {off.map((i) => <li key={i.key} className="row !min-h-[50px] !py-1"><span className="flex-1 font-semibold">{i.name}</span><ActionButton action={i.back} className="lnk" pendingText="Saving…">Put back</ActionButton></li>)}
            </ul>
          </details>
        )}
      </section>
    </ListFile>
  );
}
