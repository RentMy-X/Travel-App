import Link from "next/link";
import { notFound } from "next/navigation";
import NamesToSheet from "@/components/NamesToSheet";
import { RowLink, Screen, ScreenHead } from "@/components/Screen";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { townList } from "@/lib/names";

/** The list of our own names for towns, on the alphabet. */
export default async function TownNames() {
  if (!(await isAdmin()) || !townList().version) notFound(); // no list in the database yet: db/0030_town_names.sql
  const rows = await sql<{ id: number; name: string; old_name: string | null; map_name: string; lat: number; lon: number; changed: string }[]>`
    select id::int as id, name, old_name, map_name, lat, lon, updated_at::date::text as changed from travel.town_names where active order by lower(name)`;
  return (
    <>
      <ScreenHead back="/admin" title="Town names" sub={`${rows.length} ${rows.length === 1 ? "town" : "towns"} on the list`} />
      <Screen className="space-y-6 !pb-16">
        <p className="leading-snug">Riders see the new name with the old name in brackets, in saved trips too. They can search for either.</p>
        <Link href="/admin/names/new" className="btn w-full">Add a town</Link>
        <section>{rows.map((r) => <RowLink key={r.id} href={`/admin/names/${r.id}`} title={r.name} sub={r.old_name ? `Old name: ${r.old_name}` : "No old name"} />)}</section>
        <NamesToSheet rows={rows.map((r) => [r.name, r.old_name ?? "", r.map_name, r.lat, r.lon, r.changed])} />
      </Screen>
    </>
  );
}
