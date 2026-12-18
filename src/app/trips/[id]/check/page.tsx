import CheckList from "@/components/CheckList";
import { sql } from "@/lib/db";

export default async function Check({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const checks = await sql<{ id: number; text: string; done: boolean }[]>`
    select id, text, done from travel.trip_checks where trip_id = ${+id} order by sort, id`;
  return <CheckList tripId={+id} checks={checks} />;
}
