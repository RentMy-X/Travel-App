import { notFound } from "next/navigation";
import TripBar from "@/components/TripBar";
import { owns } from "@/lib/own";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function TripLayout({ params, children }: { params: Promise<{ id: string }>; children: React.ReactNode }) {
  const { id } = await params;
  if (!(await owns("trips", id))) notFound();
  // "Before you go" (/check) has no link for now (Jesse, Dec 22); the page and its data are kept for later.
  return <>{children}<TripBar id={id} /></>;
}
