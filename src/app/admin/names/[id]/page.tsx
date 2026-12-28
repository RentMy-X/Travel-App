import { notFound } from "next/navigation";
import { Screen, ScreenHead } from "@/components/Screen";
import TownNameForm from "@/components/TownNameForm";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { townList } from "@/lib/names";

/** One town on the list of names, or "new" to add one. */
export default async function OneTownName({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin()) || !townList().version) notFound(); // no list in the database yet: db/0030_town_names.sql
  const { id } = await params;
  if (id === "new") return <><ScreenHead back="/admin/names" title="Add a town" sub="Town names" /><Screen><TownNameForm /></Screen></>;
  const [r] = /^\d{1,9}$/.test(id) ? await sql<{ id: number; name: string; old_name: string | null; map_name: string }[]>`
    select id::int as id, name, old_name, map_name from travel.town_names where id = ${id} and active` : [];
  if (!r) notFound();
  return <><ScreenHead back="/admin/names" title={r.name} sub="Town names" /><Screen><TownNameForm id={r.id} name={r.name} old={r.old_name ?? ""} map={r.map_name} /></Screen></>;
}
