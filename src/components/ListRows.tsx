import Link from "next/link";
import Icon from "./Icon";
import Saved from "./Saved";
import { itemText, uncategorized, UNCATEGORIZED } from "@/lib/packing";
import type { Units } from "@/lib/units";
import type { DefaultItem } from "@/lib/types";

/** Items of a list in Settings; each opens its own screen. */
export function ItemRows({ items, base, saved, u }: { items: DefaultItem[]; base: string; u: Units; /** The one that was just added or changed. */ saved?: string }) {
  return (
    <ul>
      {items.map((i) => {
        const sub = itemText(i, u);
        const row = (
            <Link href={`${base}/${i.id}`} className="row !min-h-[50px] !py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block leading-snug font-semibold break-words">{i.qty > 1 && `${i.qty} × `}{i.name}</span>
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
