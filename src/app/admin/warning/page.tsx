import { notFound } from "next/navigation";
import OpenList from "@/components/OpenList";
import { RowBody, Screen, ScreenHead } from "@/components/Screen";
import { NOTICE, noticeText } from "@/lib/notice";
import { acceptedAt, admin, hasAccepted, listAgreements } from "@/lib/riders";

/** Who accepted the safety warning, and when (Jesse, Dec 28). */
export default async function Warning() {
  if (!(await admin())) notFound();
  const all = await listAgreements();
  const yes = all.filter(hasAccepted), no = all.filter((r) => !hasAccepted(r));
  return (
    <>
      <ScreenHead back="/admin" title="Safety warning" sub="Riders accept it before they can use the app" />
      <Screen className="space-y-6 !pb-16">
        <section>{([["Not accepted yet", no], ["Accepted", yes]] as const).map(([title, list]) => list.length > 0 && (
          <OpenList key={title} id={`warning-${title}`} title={title} count={list.length}>
            {list.map((r) => <div key={r.id} className="row active:!bg-transparent"><RowBody icon="user" title={r.name} sub={acceptedAt(r)} right={<span />} /></div>)}
          </OpenList>
        ))}</section>
        <section>
          <h2 className="h2 mb-2">The wording, version {NOTICE.version}</h2>
          <p className="rounded-2xl bg-sand p-4 text-[15px] leading-snug whitespace-pre-line">{noticeText()}</p>
        </section>
      </Screen>
    </>
  );
}
