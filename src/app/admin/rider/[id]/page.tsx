import { notFound, redirect } from "next/navigation";
import RiderAdmin from "@/components/RiderAdmin";
import { Screen, ScreenHead } from "@/components/Screen";
import { fmtDay } from "@/lib/dates";
import { admin, listRiders } from "@/lib/riders";

/** One rider, for an admin: only the login. No trips, bikes or activity. */
export default async function RiderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await admin();
  if (!me) notFound();
  if (String(me.id) === id) redirect("/settings/account");
  const r = (await listRiders()).find((x) => String(x.id) === id);
  if (!r) notFound();
  const day = (d: string) => fmtDay(d, { day: "numeric", month: "short", year: "numeric" });
  return (
    <>
      <ScreenHead back="/admin" title={r.name} sub={r.joined ? `Joined ${day(r.joined)}${r.blocked ? ", blocked" : r.is_admin ? ", admin" : ""}` : r.link ? `Invited, link not used yet. It works until ${day(r.link.expires.slice(0, 10))}.` : "Invited, but the link is out of date"} />
      <Screen><RiderAdmin id={r.id} name={r.name} joined={!!r.joined} blocked={r.blocked} isAdmin={r.is_admin} /></Screen>
    </>
  );
}
