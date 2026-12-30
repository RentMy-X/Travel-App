import { notFound, redirect } from "next/navigation";
import RiderAdmin from "@/components/RiderAdmin";
import { RowBody, RowLink, Screen, ScreenHead } from "@/components/Screen";
import { testers } from "@/lib/beta";
import { fmtDay } from "@/lib/dates";
import { acceptedAt, admin, lastOpened, listAgreements, listRiders } from "@/lib/riders";

/** One rider, for an admin: only the login and when they last opened the app. No trips or bikes. */
export default async function RiderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await admin();
  if (!me) notFound();
  if (String(me.id) === id) redirect("/settings/account");
  const r = (await listRiders()).find((x) => String(x.id) === id);
  if (!r) notFound();
  const test = (await testers())?.some((t) => t.id === r.id);
  const warned = (await listAgreements()).find((x) => x.id === r.id);
  const day = (d: string) => fmtDay(d, { day: "numeric", month: "short", year: "numeric" });
  return (
    <>
      <ScreenHead back="/admin" title={r.name} sub={r.joined ? <>{`Joined ${day(r.joined)}${r.blocked ? ", blocked" : r.is_admin ? ", admin" : ""}`}{lastOpened(r) && <span className="block">{lastOpened(r)}</span>}</> : r.link ? `Invited, link not used yet. It works until ${day(r.link.expires.slice(0, 10))}.` : "Invited, but the link is out of date"} />
      <Screen><RiderAdmin id={r.id} name={r.name} joined={!!r.joined} blocked={r.blocked} isAdmin={r.is_admin} />{warned && <div className="row active:!bg-transparent"><RowBody icon="check" title="Safety warning" sub={acceptedAt(warned)} right={<span />} /></div>}{test && <RowLink href={`/admin/beta/${r.id}`} icon="flag" title="Beta test" sub="The three ticks and the feedback" />}</Screen>
    </>
  );
}
