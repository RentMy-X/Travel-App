import Link from "next/link";
import Icon from "./Icon";
import { itemText } from "@/lib/packing";
import type { DefaultItem } from "@/lib/types";

/** Items of a list in Settings; each opens its own screen. */
export function ItemRows({ items, base }: { items: DefaultItem[]; base: string }) {
  return (
    <ul>
      {items.map((i) => {
        const sub = itemText(i);
        return (
          <li key={i.id}>
            <Link href={`${base}/${i.id}`} className="row !min-h-[50px] !py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block leading-snug font-semibold break-words">{i.qty > 1 && `${i.qty} × `}{i.name}</span>
                {sub && <span className="block text-sm leading-snug text-muted">{sub}</span>}
              </span>
              {i.important && <span role="img" aria-label="Important Item" className="flex text-sea-dark"><Icon name="bell" size={19} /></span>}
              <Icon name="next" size={16} className="text-[#8a8d90]" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The same items under their category names, in the app's order. */
export function byCategory<T extends { category: string }>(items: T[], order: string[]): [string, T[]][] {
  return order.map((c) => [c, items.filter((i) => i.category === c)] as [string, T[]]).filter(([, l]) => l.length > 0);
}

export function ListTabs({ on }: { on: "own" | "default" }) {
  return (
    <nav aria-label="Which list" className="flex gap-1 rounded-[13px] bg-[#f1f1f0] p-1">
      {([["own", "My list", "/settings/packing"], ["default", "Default list", "/settings/packing/default"]] as const).map(([k, l, href]) => (
        <Link key={k} href={href} aria-current={on === k ? "page" : undefined} className={`flex min-h-[46px] flex-1 items-center justify-center rounded-[10px] font-semibold ${on === k ? "bg-white" : "text-muted"}`}>{l}</Link>
      ))}
    </nav>
  );
}
