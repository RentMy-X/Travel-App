import { notFound } from "next/navigation";
import VehicleForm from "@/components/VehicleForm";
import { allModesOn, maxDayKm, vehicles } from "@/lib/trips";

export default async function VehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = id === "new" ? null : (await vehicles()).find((x) => String(x.id) === id);
  if (v === undefined) notFound();
  // Without air and car trips the app has only motorcycles.
  return <VehicleForm v={v} cars={(await allModesOn()) || v?.kind === "car"} dayKm={await maxDayKm()} />;
}
