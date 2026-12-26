import { notFound, redirect } from "next/navigation";
import { deleteDefaultItem } from "@/app/actions";
import ItemForm from "@/components/ItemForm";
import RemoveButton from "@/components/RemoveButton";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { toInput } from "@/lib/itemInput";
import { categories, options } from "@/lib/trips";
import type { DefaultItem } from "@/lib/types";

export default async function DefaultItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await isAdmin())) redirect("/settings/packing");
  const [i] = /^\d+$/.test(id) ? await sql<DefaultItem[]>`select * from travel.default_items where id = ${id}` : [];
  if (!i && id !== "new") notFound();
  const back = "/settings/packing/default";
  return (
    <>
      <ItemForm target={{ on: "default", id: i ? Number(i.id) : 0 }} categories={await categories()} activities={await options("activity")} start={i && toInput(i)} done={back} />
      {i && <RemoveButton action={deleteDefaultItem.bind(null, i.id)} back={back} title={i.name} question="Take it off the Default list?" note="New riders no longer start with it. Riders who already have it keep it.">Take it off the Default list</RemoveButton>}
    </>
  );
}
