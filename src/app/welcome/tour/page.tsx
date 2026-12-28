import UnitsProvider from "@/components/UnitsProvider";
import { units } from "@/lib/myUnits";
import { redirect } from "next/navigation";
import Tour from "@/components/Tour";
import { sql } from "@/lib/db";
import { rider } from "@/lib/riders";
import { vehicles } from "@/lib/trips";

export const dynamic = "force-dynamic";
export const metadata = { title: "Welcome Tour" };

/** The Welcome Tour: five stops on an example trip that is only drawn here, never saved. */
export default async function TourPage() {
  const r = await rider();
  if (r.welcome === "beta" || r.welcome === "bike") redirect("/welcome");
  const bike = (await vehicles()).find((v) => v.kind === "motorcycle" && v.active);
  const [n] = await sql<{ items: number }[]>`select count(*)::int as items from travel.packing_items where rider_id = ${r.id} and active`;
  return <UnitsProvider choice={(await units()).choice}><Tour items={n.items} bike={bike ? { name: bike.name, icon: bike.icon, color: bike.icon_color, day: bike.max_day_km ?? 400, refuel: bike.refuel_km } : { name: "Your bike", icon: "adventure", color: "blue", day: 400, refuel: 280 }} /></UnitsProvider>;
}
