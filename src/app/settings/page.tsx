import { AdminLine } from "@/components/NewSignups";
import Link from "next/link";
import BikeIcon, { VanIcon } from "@/components/BikeIcon";
import Icon from "@/components/Icon";
import { RowLink } from "@/components/Screen";
import { listRiders, rider as loggedIn } from "@/lib/riders";
import { listSignups } from "@/lib/signups";
import { lastsText } from "@/lib/packing";
import { sql } from "@/lib/db";
import { hoursText } from "@/lib/limits";
import { levelName } from "@/lib/levels";
import { allModesOn, defaultBikeId, maxDayKm, maxRideHours, riderLevel, vehicles } from "@/lib/trips";
import { units } from "@/lib/myUnits";

export default async function Settings() {
  const u = await units();
  const rider = await loggedIn();
  // Only motorcycles: a support vehicle is a yes or no on the trip (Jesse, Dec 27). Cars come back with the air and car trips.
  const allModes = await allModesOn();
  const vs = (await vehicles()).filter((v) => allModes || v.kind === "motorcycle");
  // Only with a choice of bikes does it matter which one new trips start with.
  const def = vs.filter((v) => v.active && v.kind === "motorcycle").length > 1 ? await defaultBikeId() : null;
  const dayKm = await maxDayKm();
  const hours = await maxRideHours();
  const { level, chosen } = await riderLevel();
  const [n] = await sql<{ items: number; skipped: number; tips: number; shared: number }[]>`
    select (select count(*)::int from travel.packing_items where rider_id = ${rider.id} and active) as items, (select count(*)::int from travel.skipped_stations where rider_id = ${rider.id}) as skipped, (select count(*)::int from travel.tips where rider_id = ${rider.id} and type is not null) as tips,
      (select count(*)::int from travel.tips where rider_id = ${rider.id} and status = 'approved') as shared`;
  // Only for admins: what waits for them, and how many riders have joined (not an open invitation, nor somebody who is out of the test).
  const riders = rider.is_admin ? (await listRiders()).filter((r) => r.joined && !r.betaOut).length : 0;
  const [check] = rider.is_admin ? await sql<{ n: number }[]>`select (select count(*)::int from travel.tips where status = 'new' and type is not null and rider_id is distinct from ${rider.id})
    + (select count(distinct a.tip_id)::int from travel.tip_answers a join travel.tips t on t.id = a.tip_id where not a.agrees and a.settled_at is null and t.status = 'approved') as n` : [];
  const signups = rider.is_admin ? (await listSignups())?.map((s) => s.id) ?? [] : [];
  const [rule] = await sql<{ name: string; days_per_item: number }[]>`select name, days_per_item from travel.clothing_rules where rider_id = ${rider.id} and active and days_per_item is not null order by sort limit 1`;
  return (
    <>
      {rider.is_admin && (
        <section aria-label="Admin" className="rounded-2xl bg-ink px-4 py-3.5 text-white">
          <p className="text-sm font-semibold text-[#facc15]">Admin, other riders never see this</p>
          <Link href="/admin" className="flex min-h-[52px] items-center">
            <span className="flex-1"><b className="block text-lg leading-tight">Admin page</b><span className="text-[15px] text-[#d4d4d4]"><AdminLine ids={signups} tips={check?.n ?? 0} riders={riders} /></span></span>
            <Icon name="next" size={18} />
          </Link>
        </section>
      )}
      <section>
        {vs.map((v) => (
          <RowLink key={v.id} href={`/settings/vehicle/${v.id}`} title={String(v.id) === def ? <>{v.name} <span className="ml-1 inline-block rounded-full bg-sand px-2.5 py-0.5 align-[2px] text-[13px] leading-snug font-semibold text-sea-dark">Default</span></> : v.name}
            icon={v.kind === "motorcycle" ? <BikeIcon kind={v.icon} color={v.icon_color} className="h-8 w-[52px] shrink-0" /> : <VanIcon className="h-8 w-[52px] shrink-0" />}
            sub={`${v.kind === "motorcycle" ? `${u.d(v.max_day_km ?? dayKm)} a day, fuel every ${u.d(v.refuel_km)}` : `Car, fuel every ${u.d(v.refuel_km)}`}${v.active ? "" : ", hidden"}`} />
        ))}
        <RowLink href="/settings/more/hours" title="Riding hours a day" sub={`${hoursText(hours)} a day at most, time on the bike only`} />
        <div className="border-t border-line"><Link href="/settings/vehicle/new" className="lnk">{allModes ? "Add a vehicle" : "Add a motorcycle"}</Link></div>
      </section>
      <section>
        <h2 className="h2 mb-2">What the app remembers</h2>
        <RowLink href="/settings/packing" title="Packing list" sub={`${n.items} item${n.items === 1 ? "" : "s"}`} />
        <RowLink href="/settings/clothing" title="Clothing amounts" sub={rule ? `For example, ${rule.name.toLowerCase()}: ${lastsText(Number(rule.days_per_item))}` : undefined} />
        <RowLink href="/settings/choices" title="Activities and places to sleep" />
        <RowLink href="/settings/skipped" title="Skipped Refueling Points" sub={n.skipped ? `${n.skipped} skipped` : "None"} />
        <RowLink href="/tips" title="Your tips" sub={n.tips ? `${n.tips} tip${n.tips === 1 ? "" : "s"}, ${n.shared === n.tips ? "" : `${n.shared} `}shared with other riders` : "None yet"} />
      </section>
      <section>
        <h2 className="h2 mb-2">You</h2>
        <RowLink href="/settings/account" title="Your account" sub={rider.email ?? undefined} />
        <RowLink href="/settings/level" title="Riding level on gravel" sub={chosen ? levelName(level) : `${levelName(level)}, until you choose`} />
        <RowLink href="/settings/units" title="Units" sub={`${u.choice.dist === "mi" ? "Miles" : "Kilometres"} and ${u.degree}`} />
        <RowLink href="/report" title="Report a problem" sub="Something is wrong or unclear" />
        <RowLink href="/welcome/tour" title="Welcome Tour" sub="See it again" />
        <div className="border-t border-line"><Link href="/settings/more" className="lnk">More settings</Link></div>
      </section>
    </>
  );
}
