import Link from "next/link";
import Icon from "./Icon";
import Saved from "./Saved";
import SideToggle from "./SideToggle";
import { itemText, uncategorized, UNCATEGORIZED } from "@/lib/packing";
import type { Units } from "@/lib/units";
import type { DefaultItem } from "@/lib/types";

/** A line of the rider's own list: the item opens its own screen, bike or vehicle is chosen right here (Jesse, Jan 1). */
export function OwnRow({ href, title, sub, important, side }: { href: string; title: string; sub: string; important: boolean; side: React.ReactNode }) {
  return (
    <div className="row !min-h-[50px] !gap-2.5 !py-1.5 active:!bg-transparent">
      <Link href={href} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 active:bg-sand">
        <span className="min-w-0 flex-1">
          <span className="block leading-snug font-semibold break-words">{title}</span>
          {sub && <span className="block text-sm leading-snug text-muted">{sub}</span>}
        </span>
        {important && <span role="img" aria-label="Important Item" className="flex text-sea-dark"><Icon name="bell" size={19} /></span>}
      </Link>
      {side}
      <Link href={href} aria-hidden tabIndex={-1} className="-mr-1 flex min-h-11 items-center px-1"><Icon name="next" size={16} className="text-[#8a8d90]" /></Link>
    </div>
  );
}

/** Items of a list in Settings; each opens its own screen. `own`: the rider's own list, with bike or vehicle on each line. */
export function ItemRows({ items, base, saved, u, own }: { items: DefaultItem[]; base: string; u: Units; own?: boolean; /** The one that was just added or changed. */ saved?: string }) {
  return (
    <ul>
      {items.map((i) => {
        const title = `${i.qty > 1 ? `${i.qty} × ` : ""}${i.name}`, sub = itemText(own ? { ...i, default_location: "bag" } : i, u);
        const row = own ? <OwnRow href={`${base}/${i.id}`} title={title} sub={sub} important={i.important} side={<SideToggle item={{ on: "own", id: Number(i.id) }} name={i.name} onBike={i.default_location === "bike"} fixed={!i.bike_ok} />} /> : (
            <Link href={`${base}/${i.id}`} className="row !min-h-[50px] !py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block leading-snug font-semibold break-words">{title}</span>
                {sub && <span className="block text-sm leading-snug text-muted">{sub}</span>}
              </span>
              {i.important && <span role="img" aria-label="Important Item" className="flex text-sea-dark"><Icon name="bell" size={19} /></span>}
              <Icon name="next" size={16} className="text-[#8a8d90]" />
            </Link>
        );
        return <li key={i.id}>{saved === String(i.id) ? <Saved under={uncategorized(i) ? UNCATEGORIZED : i.category}>{row}</Saved> : row}</li>;
      })}
    </ul>
  );
}

/** The same items under their category names, in the app's order. */
export function byCategory<T extends { category: string }>(items: T[], order: string[]): [string, T[]][] {
  return order.map((c) => [c, items.filter((i) => i.category === c)] as [string, T[]]).filter(([, l]) => l.length > 0);
}
