import CheckList from "@/components/CheckList";
import { Screen, ScreenHead } from "@/components/Screen";
import { sql } from "@/lib/db";
import { owns } from "@/lib/own";
import { notFound } from "next/navigation";

export default async function Check({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!(await owns("trips", id))) notFound();
  const checks = await sql<{ id: number; text: string; done: boolean }[]>`
    select id, text, done from travel.trip_checks where trip_id = ${+id} order by sort, id`;
  return <><ScreenHead back={`/trips/${id}`} title="Before you go" /><Screen><CheckList tripId={+id} checks={checks} /></Screen></>;
}
