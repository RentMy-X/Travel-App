import { tripTitles } from "@/lib/title";
import { notFound } from "next/navigation";
import Header from "@/components/Header";
import Tabs from "@/components/Tabs";
import { loadTrip } from "@/lib/trips";
import { today } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function TripLayout({ params, children }: { params: Promise<{ id: string }>; children: React.ReactNode }) {
  const { id } = await params;
  const t = await loadTrip(+id);
  if (!t) notFound();
  const drives = t.legs.some((l) => l.mode !== "air");
  const ended = t.trip.end_date <= today();
  const tabs = [
    { href: "", label: "Overview" },
    ...(drives ? [{ href: "/fuel", label: "Route planning" }] : []),
    { href: "/pack", label: "Packing list" },
    // "Before you go" (/check) is hidden for now (Jesse, Dec 22); the page and its data are kept for later.
    { href: "/review", label: ended || t.trip.status === "reviewed" ? "Review ●" : "Review" },
  ];
  return (
    <>
      <Header back="/" title={tripTitles(t.trip.name, t.trip.direction, t.legs).title} />
      <Tabs base={`/trips/${id}`} tabs={tabs} />
      <main className="mx-auto max-w-xl space-y-4 px-4 py-4 pb-16">{children}</main>
    </>
  );
}
