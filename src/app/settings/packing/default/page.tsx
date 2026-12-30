import Link from "next/link";
import { redirect } from "next/navigation";
import AdminBox from "@/components/AdminBox";
import Icon from "@/components/Icon";
import { byCategory, ItemRows, ListTabs } from "@/components/ListRows";
import { RowLink } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { categories } from "@/lib/trips";
import type { DefaultItem } from "@/lib/types";

/** The Default list, which every new rider starts with. Only for admins. */
export default async function DefaultList() {
  if (!(await isAdmin())) redirect("/settings/packing");
  const items = await sql<DefaultItem[]>`select * from travel.default_items order by sort, name`;
  return (
    <>
      <ListTabs on="default" />
      {/* Also at the top, because the list is long (Jesse, Dec 30). */}
      <Link href="/settings/packing/default/new" className="btn w-full">Add an item</Link>
      <AdminBox title="What every new rider starts with" sub="Changes here never touch the list of a rider who already has one." />
      <p className="flex gap-2.5 text-[15px] leading-snug text-muted"><Icon name="bell" size={20} className="text-sea-dark" />Starts as an Important Item. The rider can change that.</p>
      {byCategory(items, await categories()).map(([c, l]) => (
        <section key={c}><h2 className="h2 mb-1.5">{c}</h2><ItemRows items={l} base="/settings/packing/default" /></section>
      ))}
      <section><h2 className="h2 mb-1.5">Clothing amounts</h2><RowLink href="/settings/clothing" title="Clothing amounts" sub="Worked out from the days and the weather" /></section>
      <Link href="/settings/packing/default/new" className="btn w-full">Add an item</Link>
    </>
  );
}
