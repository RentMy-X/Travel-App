import Link from "next/link";
import BikeIcon, { VanIcon } from "@/components/BikeIcon";
import { RowLink } from "@/components/Screen";
import { lastsText } from "@/lib/packing";
import { sql } from "@/lib/db";
import { maxDayKm, vehicles } from "@/lib/trips";

export default async function Settings() {
  const vs = await vehicles();
  const dayKm = await maxDayKm();
  const [n] = await sql<{ items: number; skipped: number; tips: number }[]>`
    select (select count(*)::int from travel.packing_items where active) as items, (select count(*)::int from travel.skipped_stations) as skipped, (select count(*)::int from travel.tips) as tips`;
  const [rule] = await sql<{ name: string; days_per_item: number }[]>`select name, days_per_item from travel.clothing_rules where active and days_per_item is not null order by sort limit 1`;
  return (
    <>
      <section>
        {vs.map((v) => (
          <RowLink key={v.id} href={`/settings/vehicle/${v.id}`} title={v.name}
            icon={v.kind === "motorcycle" ? <BikeIcon kind={v.icon} color={v.icon_color} className="h-8 w-[52px] shrink-0" /> : <VanIcon className="h-8 w-[52px] shrink-0" />}
            sub={`${v.kind === "motorcycle" ? `${v.max_day_km ?? dayKm} km a day, fuel every ${v.refuel_km} km` : `Support vehicle, fuel every ${v.refuel_km} km`}${v.active ? "" : ", hidden"}`} />
        ))}
        <div className="border-t border-line"><Link href="/settings/vehicle/new" className="lnk">Add a vehicle</Link></div>
      </section>
      <section>
        <h2 className="h2 mb-2">What the app remembers</h2>
        <RowLink href="/settings/packing" title="Packing list" sub={`${n.items} item${n.items === 1 ? "" : "s"}`} />
        <RowLink href="/settings/clothing" title="Clothing amounts" sub={rule ? `For example, ${rule.name.toLowerCase()}: ${lastsText(Number(rule.days_per_item))}` : undefined} />
        <RowLink href="/settings/choices" title="Activities and places to sleep" />
        <RowLink href="/settings/skipped" title="Skipped Refueling Points" sub={n.skipped ? `${n.skipped} skipped` : "None"} />
        <RowLink href="/tips" title="Your tips" sub={n.tips ? `${n.tips} tip${n.tips === 1 ? "" : "s"}` : "None yet"} />
        <div className="border-t border-line"><Link href="/settings/more" className="lnk">More settings</Link></div>
      </section>
    </>
  );
}
