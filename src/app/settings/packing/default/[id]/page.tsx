import { notFound, redirect } from "next/navigation";
import { deleteDefaultItem } from "@/app/actions";
import AddForm from "@/components/AddForm";
import ItemScreen from "@/components/ItemScreen";
import RemoveButton from "@/components/RemoveButton";
import { isAdmin } from "@/lib/admin";
import { sql } from "@/lib/db";
import { ofItem } from "@/lib/itemView";
import { categories, laundryDays, options } from "@/lib/trips";
import type { DefaultItem } from "@/lib/types";

export default async function DefaultItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, back = "/settings/packing/default";
  if (!(await isAdmin())) redirect("/settings/packing");
  if (id === "new") return <AddForm to={{ list: "default" }} activities={await options("activity")} notes={{}} washing={await laundryDays()} categories={(await categories()).filter((c) => c !== "Clothing")} back={back} />;
  const [i] = /^\d+$/.test(id) ? await sql<DefaultItem[]>`select * from travel.default_items where id = ${id}` : [];
  if (!i) notFound();
  return (
    <ItemScreen item={ofItem("default", i)} back={back} categories={await categories()} activities={await options("activity")} notes={{}} washing={await laundryDays()}
      remove={<RemoveButton action={deleteDefaultItem.bind(null, i.id)} back={back} title={i.name} question="Take it off the Default list?" note="New riders no longer start with it. Riders who already have it keep it.">Take it off the Default list</RemoveButton>} />
  );
}
