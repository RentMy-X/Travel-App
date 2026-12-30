import { notFound } from "next/navigation";
import VehicleForm from "@/components/VehicleForm";
import { allModesOn, defaultBikeId, maxDayKm, vehicles } from "@/lib/trips";

export default async function VehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const all = await vehicles();
  const v = id === "new" ? null : all.find((x) => String(x.id) === id);
  if (v === undefined) notFound();
  const def = await defaultBikeId(), bikes = all.filter((x) => x.active && x.kind === "motorcycle"), isDefault = !!v && String(v.id) === def;
  // The bike new trips start with when this one isn't the default: the chosen one, or the first in the list.
  const others = bikes.filter((x) => String(x.id) !== id), first = (isDefault ? null : bikes.find((x) => String(x.id) === def)) ?? bikes[0];
  // Without air and car trips the app has only motorcycles.
  return <VehicleForm v={v} cars={(await allModesOn()) || v?.kind === "car"} dayKm={await maxDayKm()}
    start={others.length ? { isDefault, first: String(first.id) === id ? null : first.name, other: (others.find((x) => String(x.id) === def) ?? others[0]).name } : null} />;
}
