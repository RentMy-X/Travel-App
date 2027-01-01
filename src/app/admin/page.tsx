import Link from "next/link";
import { notFound } from "next/navigation";
import Icon from "@/components/Icon";
import { NewSignups } from "@/components/NewSignups";
import OpenList from "@/components/OpenList";
import { RowBody, RowLink, Screen, ScreenHead } from "@/components/Screen";
import { yesterday } from "@/lib/active";
import { finished, testers } from "@/lib/beta";
import { fmtDay, today } from "@/lib/dates";
import { sql } from "@/lib/db";
import { LEFT } from "@/lib/left";
import { openTalks, unanswered } from "@/lib/tipQuestions";
import { townList } from "@/lib/names";
import { activeCounts, admin, hasAccepted, listAgreements, listRiders } from "@/lib/riders";
import { listSignups, whereRidersLive } from "@/lib/signups";

type Totals = { trips: number; km: number; ridden: number; tripDays: number | null; activeDays: number; riders: number; pdfs: number; tips: number };

export default async function Admin() {
  const me = await admin();
  if (!me) notFound();
  const riders = await listRiders();
  const asked = [...((await openTalks()) ?? [])].filter(([, talk]) => unanswered(talk)).length; // the rider has to answer first
  const waiting = await sql<{ n: number }[]>`select count(*)::int as n from travel.tips where status = 'new' and type is not null and rider_id is distinct from ${me.id}
    union all select count(*)::int from travel.road_fixes where status = 'new' and rider_id is distinct from ${me.id}
    union all select count(distinct a.tip_id)::int from travel.tip_answers a join travel.tips t on t.id = a.tip_id where not a.agrees and a.settled_at is null and t.status = 'approved'`;
  const n = waiting.reduce((x, r) => x + r.n, 0) - asked;
  const signups = await listSignups(), toInvite = signups?.filter((s) => s.state === "new").length ?? 0, listed = signups?.filter((s) => s.state === "listed").length ?? 0;
  const test = (await testers())?.filter((t) => t.offer), warned = await listAgreements();
  const last = yesterday(await activeCounts(), today());
  const live = (await whereRidersLive())?.joined, top = live?.groups[0];
  const [{ a }] = await sql<{ a: Totals }[]>`select travel.activity(30) as a`;
  const s = (x: number, one: string, more = `${one}s`) => (x === 1 ? one : more);
  const stats: [string, string][] = [
    [String(a.trips), `${s(a.trips, "trip")} planned`], [`${a.km.toLocaleString("en-US")} km`, "planned"],
    [String(a.ridden), `${s(a.ridden, "trip")} ridden`], [a.tripDays == null ? "–" : `${Number(a.tripDays)} ${s(Number(a.tripDays), "day")}`, "average trip"],
    [String(a.activeDays), `${s(a.activeDays, "day")} with someone in the app`], [String(a.tips), `${s(a.tips, "tip")} added`],
    [String(a.pdfs), `trip ${s(a.pdfs, "PDF")} downloaded`], [String(a.riders), `${s(a.riders, "rider")} used the app`],
  ];
  return (
    <>
      <ScreenHead back="/settings" title="Admin page" sub="Only admins see this" />
      <Screen className="space-y-6 !pb-16">
        <section>
          <RowLink href="/admin/active" icon="stats" title="Active riders" sub={last.riders ? `${last.active} of ${last.riders} yesterday, ${last.pct}%` : "No riders yet"} />
          {live && <RowLink href="/admin/where" icon="globe" title="Where riders live" sub={top ? `${top.n} of ${live.total} in ${top.name}, ${top.pct}` : "Riders per continent"} />}
          {signups && <RowLink href="/admin/signups" icon="user" title="Sign-ups" sub={[toInvite && `${toInvite} to invite`, listed && `${listed} on the Waiting List`].filter(Boolean).join(", ") || "Nobody to invite"}
            right={<NewSignups ids={signups.map((s) => s.id)}><Icon name="next" size={18} className="text-[#8a8d90]" /></NewSignups>} />}
          {test && <RowLink href="/admin/beta" icon="flag" title="Beta test" sub={test.length ? `${test.filter(finished).length} of ${test.length} ${s(test.length, "rider")} finished` : "No riders yet"} />}
          <RowLink href="/admin/warning" icon="check" title="Safety warning" sub={`${warned.filter(hasAccepted).length} of ${warned.length} ${s(warned.length, "rider")} accepted it`} />
          <RowLink href="/admin/tips" icon="tip" title="Tips to check" sub={n ? "Riders wait for your answer" : asked ? `${asked} ${s(asked, "waits", "wait")} for the rider's answer` : "Nothing to check"} right={n ? <span className="tag">{n} new</span> : undefined} />
          {townList().version > 0 && <RowLink href="/admin/names" icon="map" title="Town names" sub="New and old names, for all riders" />}
          <RowLink href="/settings/packing/default" icon="bag" title="Default packing list" sub="What every new rider starts with" />
        </section>
        <section>
          {([["Riders", riders.filter((r) => r.joined && !r.betaOut)], ["Invited, not joined yet", riders.filter((r) => !r.joined)], [LEFT, riders.filter((r) => r.joined && r.betaOut)]] as const).map(([title, list]) => list.length > 0 && <OpenList key={title} id={`admin-${title}`} title={title} count={list.length}>{list.map((r) => {
            const sub = !r.joined ? (r.link ? "Invited, link not used yet" : "Invited, link out of date") : [r.blocked && "Blocked", r.is_admin && "Admin", `Joined ${fmtDay(r.joined, { day: "numeric", month: "short", year: "numeric" })}`].filter(Boolean).slice(0, 2).join(", ");
            return r.id === me.id
              ? <div key={r.id} className="row active:!bg-transparent"><RowBody icon="user" title={r.name} sub="Admin, this is you" right={<span />} /></div>
              : <RowLink key={r.id} href={`/admin/rider/${r.id}`} icon="user" title={r.name} sub={sub} />;
          })}</OpenList>)}
          <div className="border-t border-line pt-3.5"><Link href="/admin/invite" className="btn w-full">Invite a rider</Link></div>
        </section>
        <section>
          <h2 className="h2">Activity in the app</h2>
          <p className="mb-2 text-[15px] text-muted">All riders together, last 30 days</p>
          <dl className="grid grid-cols-2 gap-x-5">
            {stats.map(([v, l]) => <div key={l} className="flex flex-col-reverse justify-end border-t border-line py-3"><dt className="text-[15px] leading-snug text-muted">{l}</dt><dd className="text-[26px] leading-tight font-bold">{v}</dd></div>)}
          </dl>
        </section>
        <p className="text-[15px] leading-snug text-muted">Totals only: no names, towns or routes. While there are only two riders, you can still work out the other one&apos;s part by taking off your own.</p>
      </Screen>
    </>
  );
}
