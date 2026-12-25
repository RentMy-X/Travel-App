import { notFound } from "next/navigation";
import TripBar from "@/components/TripBar";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function TripLayout({ params, children }: { params: Promise<{ id: string }>; children: React.ReactNode }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const [t] = await sql`select 1 from travel.trips where id = ${id}`;
  if (!t) notFound();
  // "Before you go" (/check) has no link for now (Jesse, Dec 22); the page and its data are kept for later.
  return <>{children}<TripBar id={id} /></>;
}
