import Link from "next/link";
import { redirect } from "next/navigation";
import AdminBox from "@/components/AdminBox";
import Icon from "@/components/Icon";
import { byCategory, ItemRows } from "@/components/ListRows";
import { units } from "@/lib/myUnits";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { categories } from "@/lib/trips";
import type { DefaultItem } from "@/lib/types";

/** The Default list, which every new rider starts with. Only for admins. */
export default async function DefaultList({ searchParams }: { searchParams: Promise<{ item?: string }> }) {
  const { item } = await searchParams; // just added or changed
  if (!(await isAdmin())) redirect("/settings/packing");
  const u = await units();
  const items = await sql<DefaultItem[]>`select * from travel.default_items order by sort, name`;
  return (
    <>
      <Link href="/settings/packing/default/new" className="btn w-full">Add an item</Link>
      <AdminBox title="What every new rider starts with" sub="Changes here never touch the list of a rider who already has one. Clothes aren't on it: every rider starts with the app's own." />
      <p className="flex gap-2.5 text-[15px] leading-snug text-muted"><Icon name="bell" size={20} className="text-sea-dark" />Starts as an Important Item. The rider can change that.</p>
      {byCategory(items, await categories()).map(([c, l]) => (
        <section key={c}><h2 className="h2 mb-1.5">{c}</h2><ItemRows items={l} base="/settings/packing/default" saved={item?.slice(1)} u={u} /></section>
      ))}
    </>
  );
}
